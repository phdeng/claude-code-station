import type { Project, Task } from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import type { Infra } from '../infra'
import { eventBus } from '../infra/eventBus'
import { logger } from '../infra/logger'

const IDLE_POLL_MS = 5000
const LOG_FLUSH_MS = 200
const LOG_FLUSH_LINES = 100

export interface WorkerState {
  projectId: string
  status: 'idle' | 'busy'
  currentTaskId?: string
  queueLength: number
}

export interface WorkerDeps {
  repos: Repositories
  infra: Infra
  acquireSlot: (projectId: string) => Promise<boolean>
  releaseSlot: (projectId: string) => void
  taskTimeoutMs: () => number
  onEmailNotify: (task: Task, event: 'started' | 'done' | 'failed') => Promise<void>
  /**
   * Claude 在 stdout 里用 <mail-body>...</mail-body> 包了一段 HTML 时被调用 —— 直接作为邮件正文发,
   * 跳过 digester 模板通知。由 app.ts buildDeps 注入为 EmailService.sendTaskNotification 的适配。
   */
  sendTaskReport: (task: Task, html: string) => Promise<void>
}

const MAIL_BODY_RE = /<mail-body>([\s\S]*?)<\/mail-body>/i

export class ProjectWorker {
  private stopped = false
  private busy = false
  private currentTaskId?: string

  constructor(private project: Project, private deps: WorkerDeps) {}

  getState(): WorkerState {
    const pending = this.deps.repos.tasks.findAll({ projectId: this.project.id, status: 'pending' })
    return {
      projectId: this.project.id,
      status: this.busy ? 'busy' : 'idle',
      currentTaskId: this.currentTaskId,
      queueLength: pending.length,
    }
  }

  async start() {
    logger.info({ projectId: this.project.id, name: this.project.name }, 'worker · start')
    void this.loop()
  }

  stop() {
    this.stopped = true
  }

  private async loop() {
    while (!this.stopped) {
      const task = this.deps.repos.tasks.nextPending(this.project.id)
      if (!task) {
        await sleep(IDLE_POLL_MS)
        continue
      }

      const gotSlot = await this.deps.acquireSlot(this.project.id)
      if (!gotSlot || this.stopped) return
      try {
        await this.executeOnce(task)
      } finally {
        this.deps.releaseSlot(this.project.id)
      }
    }
  }

  private async executeOnce(task: Task) {
    const claimed = this.deps.repos.tasks.claim(task.id, process.pid)
    if (!claimed) return

    this.busy = true
    this.currentTaskId = task.id
    const refreshed = this.deps.repos.tasks.findById(task.id)
    if (refreshed) {
      eventBus.emitTyped('task:started', { taskId: task.id, projectId: this.project.id })
      eventBus.emitTyped('task:updated', { task: refreshed })
    }

    void this.deps.onEmailNotify(task, 'started').catch((err) =>
      logger.error({ err, taskId: task.id }, 'notify started failed'),
    )

    // 日志批量 flush · 同时累计 stdout 供 mail-body 提取
    const logQueue: Array<{ stream: 'stdout' | 'stderr'; content: string }> = []
    const stdoutBuf: string[] = []
    let flushTimer: NodeJS.Timeout | null = null

    const flush = () => {
      if (!logQueue.length) return
      const now = Date.now()
      this.deps.repos.taskLogs.insertBatch(
        logQueue.splice(0).map((l) => ({ ...l, taskId: task.id, createdAt: now })),
      )
    }
    const queueLog = (stream: 'stdout' | 'stderr', content: string) => {
      logQueue.push({ stream, content })
      if (stream === 'stdout') stdoutBuf.push(content)
      eventBus.emitTyped('task:log', { taskId: task.id, stream, chunk: content })
      if (logQueue.length >= LOG_FLUSH_LINES) flush()
      else if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null
          flush()
        }, LOG_FLUSH_MS)
      }
    }

    let result
    try {
      result = await this.deps.infra.claude.run({
        prompt: task.prompt,
        cwd: this.project.path,
        taskId: task.id,
        timeoutMs: this.deps.taskTimeoutMs(),
        onStdout: (c) => queueLog('stdout', c),
        onStderr: (c) => queueLog('stderr', c),
      })
    } catch (err) {
      result = { exitCode: -1, killed: false, durationMs: 0 }
      queueLog('stderr', `spawn error: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      if (flushTimer) clearTimeout(flushTimer)
      flush()
    }

    const ok = result.exitCode === 0
    const status = ok ? 'done' : 'failed'
    const updated = this.deps.repos.tasks.updateStatus(task.id, status, {
      exitCode: result.exitCode,
      error: ok ? undefined : `exit ${result.exitCode}${result.killed ? ' (killed)' : ''}`,
    })

    if (updated) {
      this.deps.repos.audit.log(ok ? 'job.done' : 'job.failed', {
        taskId: task.id,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      })
      const screenshotCount = this.deps.repos.screenshots.countByTaskId(task.id)
      if (ok) {
        eventBus.emitTyped('task:done', {
          taskId: task.id,
          exitCode: result.exitCode,
          screenshotCount,
        })
      } else {
        eventBus.emitTyped('task:failed', {
          taskId: task.id,
          error: updated.error ?? 'unknown',
        })
      }
      eventBus.emitTyped('task:updated', { task: updated })

      // 任务成功 + stdout 里有 <mail-body> → 跳过 digester,直接发 HTML 报告邮件
      const reportHtml = ok ? extractMailBody(stdoutBuf.join('')) : null
      if (reportHtml) {
        void this.deps.sendTaskReport(updated, reportHtml).catch((err) =>
          logger.error({ err, taskId: task.id }, 'send task report failed'),
        )
      } else {
        void this.deps.onEmailNotify(updated, ok ? 'done' : 'failed').catch((err) =>
          logger.error({ err, taskId: task.id }, 'notify completion failed'),
        )
      }
    }

    this.busy = false
    this.currentTaskId = undefined
    eventBus.emitTyped('worker:state', this.getState())
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function extractMailBody(stdout: string): string | null {
  const m = MAIL_BODY_RE.exec(stdout)
  if (!m) return null
  const html = m[1]?.trim()
  return html && html.length > 0 ? html : null
}
