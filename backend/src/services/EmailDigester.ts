import type { Task } from '@cc-station/shared-types'
import type { EmailService } from './EmailService'
import type { Repositories } from '../repositories'
import { logger } from '../infra/logger'

/**
 * 邮件聚合器:在 N 分钟窗口内把同项目多个"任务完成"事件合并成一封摘要邮件,
 * 紧急事件直发跳过窗口,首次任务事件也单发(用户需要 reply 续接)。
 *
 * outbound 强约束:digest 邮件携带 digestTaskIds,项目内多任务合并走此字段。
 */
interface BufferedEvent {
  task: Task
  event: 'started' | 'done' | 'failed'
  ts: number
}

export class EmailDigester {
  private buffers = new Map<string, BufferedEvent[]>()
  private timers = new Map<string, NodeJS.Timeout>()
  private sentFirstByProject = new Set<string>()

  constructor(
    private emailSvc: EmailService,
    private repos: Repositories,
    private getWindowMs: () => number,
  ) {}

  /**
   * 替代 EmailService.notifyTaskEvent · 若紧急或项目首条则直发,否则进缓冲窗口。
   */
  async enqueue(task: Task, event: 'started' | 'done' | 'failed'): Promise<void> {
    // 紧急任何事件直发
    if (task.urgency === 'urgent') {
      await this.emailSvc.notifyTaskEvent(task, event)
      this.sentFirstByProject.add(task.projectId)
      return
    }

    // 首条单发(让用户可以 reply 续接)
    if (!this.sentFirstByProject.has(task.projectId)) {
      await this.emailSvc.notifyTaskEvent(task, event)
      this.sentFirstByProject.add(task.projectId)
      return
    }

    // 普通事件进入窗口
    const buf = this.buffers.get(task.projectId) ?? []
    buf.push({ task, event, ts: Date.now() })
    this.buffers.set(task.projectId, buf)

    if (!this.timers.has(task.projectId)) {
      const timer = setTimeout(() => {
        this.timers.delete(task.projectId)
        void this.flush(task.projectId).catch((err) =>
          logger.error({ err, projectId: task.projectId }, 'digest flush failed'),
        )
      }, this.getWindowMs())
      this.timers.set(task.projectId, timer)
    }
  }

  async flushAll() {
    for (const pid of [...this.buffers.keys()]) {
      await this.flush(pid)
    }
  }

  private async flush(projectId: string) {
    const buf = this.buffers.get(projectId) ?? []
    this.buffers.delete(projectId)
    if (!buf.length) return

    const project = this.repos.projects.findById(projectId)
    const projectName = project?.name ?? projectId.slice(-6)

    // 单条的话直接走单发(outbound 严约束已满足)
    if (buf.length === 1) {
      await this.emailSvc.notifyTaskEvent(buf[0]!.task, buf[0]!.event)
      return
    }

    // 多条合并 · digestTaskIds
    const body = buf
      .map((e) => {
        const icon = e.event === 'done' ? '✅' : e.event === 'failed' ? '❌' : '⏳'
        return `${icon} #${e.task.id.slice(-6)} · ${e.task.title} · ${e.event}`
      })
      .join('\n')
    const subject = `[Digest] ${projectName} · 过去 ${Math.round(this.getWindowMs() / 60_000)} 分钟 · ${buf.length} 条进展`
    const fullBody = `${subject}\n\n${body}`

    await this.emailSvc.sendTaskNotification({
      projectId,
      digestTaskIds: buf.map((e) => e.task.id),
      subject,
      bodyText: fullBody,
    })
  }

  stop() {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    this.buffers.clear()
  }
}
