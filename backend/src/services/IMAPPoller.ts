import type { Infra, IncomingMail } from '../infra'
import type { EmailService } from './EmailService'
import type { TaskService } from './TaskService'
import type { Repositories } from '../repositories'
import { logger } from '../infra/logger'

/** 处理入件 · new_task/ambiguous → 建任务;rerun → 找 parent rerun;question → 自动回复状态 */
const TASK_ID_REGEX = /\[task #([a-z0-9_-]+)/i

export class IMAPPoller {
  constructor(
    private infra: Infra,
    private emailService: EmailService,
    private taskService: TaskService,
    private repos: Repositories,
  ) {}

  async start() {
    await this.infra.imap.start(async (mail: IncomingMail) => {
      try {
        const outcome = await this.emailService.handleIncomingMail(mail)
        if (outcome !== 'queued') return
        const email = this.repos.emails.findByImapUid(mail.imapUid)
        if (!email?.classification || !email.projectId) return

        const { taskType } = email.classification

        if (taskType === 'new_task' || taskType === 'ambiguous') {
          this.taskService.createTask({
            title: email.classification.title,
            prompt: email.classification.cleanedPrompt,
            projectId: email.projectId,
            urgency: email.classification.urgency,
            source: 'email',
            sourceEmailId: email.id,
          })
          return
        }

        if (taskType === 'rerun') {
          const parent = this.findParentTask(email.subject, email.projectId)
          if (parent) {
            this.taskService.rerun(parent.id, email.classification.cleanedPrompt)
          } else {
            this.taskService.createTask({
              title: `[rerun fallback] ${email.classification.title}`,
              prompt: email.classification.cleanedPrompt,
              projectId: email.projectId,
              urgency: email.classification.urgency,
              source: 'email',
              sourceEmailId: email.id,
            })
          }
          return
        }

        if (taskType === 'question' || taskType === 'deep_question') {
          if (taskType === 'deep_question') {
            logger.info(
              { emailId: email.id },
              'email · deep_question 暂退回状态回复 · TODO: 邮件深问 V2 版本再补',
            )
          }
          const parent = this.findParentTask(email.subject, email.projectId)
          if (!parent) {
            logger.info({ emailId: email.id }, 'question without task ref · skipping auto-reply')
            return
          }
          const body = `Task #${parent.id.slice(-6)} 当前状态:${parent.status}\n\n标题:${parent.title}\n优先级:${parent.urgency}`
          await this.emailService.sendTaskNotification({
            projectId: parent.projectId,
            taskId: parent.id,
            subject: `Re: ${email.subject}`,
            bodyText: body,
          })
        }
      } catch (err) {
        logger.error({ err, imapUid: mail.imapUid }, 'inbound processing failed')
      }
    })
    logger.info({ mock: this.infra.isMocked.imap }, 'imap poller · started')
  }

  async stop() {
    await this.infra.imap.stop()
  }

  private findParentTask(subject: string, projectId: string) {
    const match = TASK_ID_REGEX.exec(subject)
    if (match) {
      const shortCode = match[1]!.toLowerCase()
      const matched = this.repos.tasks
        .findAll({ projectId })
        .find((t) => t.id.slice(-shortCode.length).toLowerCase() === shortCode)
      if (matched) return matched
    }
    return this.repos.tasks.findAll({ projectId }).find((t) => t.status === 'done')
  }
}
