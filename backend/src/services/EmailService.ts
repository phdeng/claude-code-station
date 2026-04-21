import type { Task, EmailClassification } from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import type { Infra, IncomingMail } from '../infra'
import type { SettingsService } from './SettingsService'
import { eventBus } from '../infra/eventBus'
import { logger } from '../infra/logger'
import { newId } from '../utils/id'

export class EmailService {
  constructor(
    private repos: Repositories,
    private infra: Infra,
    private settingsSvc: SettingsService,
  ) {}

  /**
   * 发通知邮件 —— **强约束**:必须指定 projectId + (taskId | digestTaskIds)。
   * 这是 outbound 邮件的唯一入口,保证所有发件都有关联。
   */
  async sendTaskNotification(params: {
    projectId: string
    taskId?: string
    digestTaskIds?: string[]
    subject: string
    bodyText: string
    bodyHtml?: string
  }): Promise<{ ok: boolean; emailId?: string; error?: string }> {
    if (!params.projectId) {
      this.repos.audit.log('email.send_rejected', {
        reason: 'no_project',
        subject: params.subject,
      })
      return { ok: false, error: 'projectId 必填(outbound 强约束)' }
    }
    if (!params.taskId && !params.digestTaskIds?.length) {
      this.repos.audit.log('email.send_rejected', {
        reason: 'no_task_context',
        subject: params.subject,
      })
      return { ok: false, error: 'taskId 或 digestTaskIds 至少一项必填(outbound 强约束)' }
    }

    const settings = this.settingsSvc.get()
    const from = settings.email.station.address
    const to = settings.email.user.address

    const emailId = newId('em')
    this.repos.emails.insert({
      id: emailId,
      direction: 'outbound',
      projectId: params.projectId,
      taskId: params.taskId,
      digestTaskIds: params.digestTaskIds,
      fromAddr: from,
      toAddr: to,
      subject: params.subject,
      bodyText: params.bodyText,
      bodyHtml: params.bodyHtml,
      smtpStatus: 'queued',
      createdAt: Date.now(),
    })

    const result = await this.infra.smtp.send({
      from,
      to,
      subject: params.subject,
      text: params.bodyText,
      html: params.bodyHtml,
    })
    const status = result.accepted ? 'sent' : 'failed'
    this.repos.emails.updateSmtpStatus(emailId, status, result.error)
    eventBus.emitTyped('email:sent', { emailId, status })
    this.repos.audit.log('email.sent', { emailId, status, taskId: params.taskId })
    return { ok: result.accepted, emailId, error: result.error }
  }

  /**
   * Task lifecycle 通知(Worker 调用此,TaskService.createTask 也调用 started 的变体)。
   */
  async notifyTaskEvent(task: Task, event: 'started' | 'done' | 'failed') {
    const subject = this.buildSubject(task, event)
    const body = this.buildBody(task, event)
    return this.sendTaskNotification({
      projectId: task.projectId,
      taskId: task.id,
      subject,
      bodyText: body,
    })
  }

  private buildSubject(task: Task, event: 'started' | 'done' | 'failed'): string {
    const label = event === 'started' ? 'Started' : event === 'done' ? 'Done 📸' : 'Failed'
    const idSlice = task.id.slice(-6)
    return `[Task #${idSlice} ${label}] ${task.title}`
  }

  private buildBody(task: Task, event: 'started' | 'done' | 'failed'): string {
    const project = this.repos.projects.findById(task.projectId)
    const head = `任务 #${task.id.slice(-6)} · ${project?.name ?? task.projectId}\n`
    const body = `标题:${task.title}\n优先级:${task.urgency}\n\n${task.prompt}\n`
    const tail =
      event === 'started'
        ? '\nStation 已开始执行,完成后会再发一封含截图的邮件。'
        : event === 'done'
          ? `\n已完成(exit ${task.exitCode ?? 0})。`
          : `\n失败(exit ${task.exitCode ?? 1}):${task.error ?? 'unknown'}`
    return head + body + tail
  }

  /**
   * Stage 1 · 简化版 inbound 处理:
   *   白名单 + reply_token + 危险词 → 通过则创建 new_task。
   *   LLM 分类推迟到 Stage 2(此处用 mock 分类器填充 classification 字段备存)。
   */
  async handleIncomingMail(mail: IncomingMail): Promise<'rejected' | 'queued' | 'duplicate'> {
    // 去重
    if (this.repos.emails.findByImapUid(mail.imapUid)) return 'duplicate'

    const settings = this.settingsSvc.get()
    const allowedSender = settings.email.user.address.toLowerCase()
    const senderClean = extractEmail(mail.from).toLowerCase()

    // 白名单
    if (senderClean !== allowedSender) {
      this.storeRejected(mail, 'sender_not_allowed')
      this.repos.audit.log('email.rejected', { reason: 'sender_not_allowed', from: mail.from })
      return 'rejected'
    }

    // reply_token
    if (!mail.bodyText.includes(settings.email.replyToken)) {
      this.storeRejected(mail, 'missing_reply_token')
      this.repos.audit.log('email.rejected', { reason: 'missing_reply_token', from: mail.from })
      return 'rejected'
    }

    // 危险词
    const hay = mail.bodyText.toLowerCase()
    const dangerousWord = settings.security.dangerousKeywords.find((w) => hay.includes(w.toLowerCase()))
    if (dangerousWord) {
      this.storeRejected(mail, 'dangerous_keyword')
      this.repos.audit.log('email.rejected', { reason: 'dangerous_keyword', word: dangerousWord })
      return 'rejected'
    }

    // Mock 分类(Stage 2 替换为真实 LLM)
    const projects = this.repos.projects.findActive()
    const classification: EmailClassification = await this.infra.anthropic.classify({
      subject: mail.subject,
      body: mail.bodyText,
      knownProjects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        tags: p.tags,
      })),
    })

    // Stage 1 简化:只处理 new_task,其他类型也建任务但标 ambiguous(Stage 2 完善)
    let projectId = classification.projectHint
    if (!projectId && projects.length > 0) projectId = projects[0]!.id
    if (!projectId) {
      this.storeRejected(mail, 'no_active_project')
      this.repos.audit.log('email.rejected', { reason: 'no_active_project' })
      return 'rejected'
    }

    const emailId = newId('em')
    this.repos.emails.insert({
      id: emailId,
      direction: 'inbound',
      projectId,
      fromAddr: mail.from,
      toAddr: mail.to,
      subject: mail.subject,
      bodyText: mail.bodyText,
      bodyHtml: mail.bodyHtml,
      imapUid: mail.imapUid,
      classification,
      createdAt: mail.receivedAt,
    })

    eventBus.emitTyped('email:received', { email: this.repos.emails.findById(emailId)! })
    logger.info(
      { emailId, taskType: classification.taskType, urgency: classification.urgency },
      'inbound email processed',
    )
    return 'queued'
  }

  private storeRejected(mail: IncomingMail, reason: string) {
    this.repos.emails.insert({
      id: newId('em'),
      direction: 'inbound',
      fromAddr: mail.from,
      toAddr: mail.to,
      subject: `[REJECTED:${reason}] ${mail.subject}`,
      bodyText: mail.bodyText,
      imapUid: mail.imapUid,
      createdAt: mail.receivedAt,
    })
  }
}

function extractEmail(addr: string): string {
  const m = addr.match(/<([^>]+)>/)
  return (m ? m[1]! : addr).trim()
}
