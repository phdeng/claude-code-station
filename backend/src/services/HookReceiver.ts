import type { Repositories } from '../repositories'
import type { Project } from '@cc-station/shared-types'
import { newId } from '../utils/id'
import { logger } from '../infra/logger'

export interface HookPayload {
  session_id?: string
  transcript_path?: string
  cwd?: string
  task_id?: string
  hook_event_name?: string
  // Claude Code 实际传的字段由 hook stdin JSON 决定,保持宽容
  [key: string]: unknown
}

export class HookReceiver {
  constructor(private repos: Repositories) {}

  /**
   * 返回是否处理了 hook。token 校验由路由层完成,这里只负责业务。
   */
  async handle(payload: HookPayload): Promise<{ ignored: boolean; reason?: string }> {
    const cwd = typeof payload.cwd === 'string' ? payload.cwd : undefined
    if (!cwd) {
      this.repos.audit.log('hook.ignored', { reason: 'no_cwd' })
      return { ignored: true, reason: 'no_cwd' }
    }

    const project: Project | undefined = this.repos.projects.findByPath(cwd)
    if (!project) {
      this.repos.audit.log('hook.ignored', { reason: 'unknown_cwd', cwd })
      return { ignored: true, reason: 'unknown_cwd' }
    }

    if (!project.integrationEnabled) {
      this.repos.audit.log('hook.ignored', {
        reason: 'integration_disabled',
        projectId: project.id,
      })
      return { ignored: true, reason: 'integration_disabled' }
    }

    // 简化:把 hook 输入存为一条 turn
    const sessionId = typeof payload.session_id === 'string' ? payload.session_id : 'unknown'
    const transcriptPath =
      typeof payload.transcript_path === 'string' ? payload.transcript_path : undefined
    const taskId = typeof payload.task_id === 'string' ? payload.task_id : undefined
    const text = typeof payload.hook_event_name === 'string' ? payload.hook_event_name : 'Stop'

    this.repos.turns.insert({
      id: newId('turn'),
      sessionId,
      taskId,
      text,
      transcriptPath,
      createdAt: Date.now(),
    })
    logger.info({ projectId: project.id, sessionId }, 'hook · turn recorded')
    return { ignored: false }
  }
}
