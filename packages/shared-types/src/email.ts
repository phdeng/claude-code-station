export type EmailDirection = 'inbound' | 'outbound'
export type EmailSmtpStatus = 'queued' | 'sent' | 'failed'
export type EmailTaskType = 'new_task' | 'rerun' | 'question' | 'deep_question' | 'ambiguous'

export interface EmailClassification {
  urgency: 'urgent' | 'normal'
  projectHint: string | null
  taskType: EmailTaskType
  title: string
  cleanedPrompt: string
  reasoning: string
}

/**
 * 邮件记录。
 *
 * 出件(direction='outbound')的关联约束(见计划 "Outbound 邮件强约束"章节):
 * - `projectId` 必填
 * - `taskId` 和 `digestTaskIds` 二选一(不能都为空):
 *    · 单任务通知 → 填 taskId
 *    · digest 摘要邮件 → 填 digestTaskIds(同 projectId 内多任务合并)
 * - backend service / API 层强制校验,违反直接 400
 *
 * 入件(direction='inbound')字段可选:
 * - LLM 分类后回填 projectId;如 subject 命中 [Task #N ...] 则回填 taskId
 */
export interface Email {
  id: string
  direction: EmailDirection

  // 关联字段:outbound 必填(见上方注释);inbound 可空,分类后回填
  projectId?: string
  taskId?: string
  digestTaskIds?: string[]

  fromAddr: string
  toAddr: string
  subject: string
  bodyText: string
  bodyHtml?: string
  smtpStatus?: EmailSmtpStatus
  error?: string
  classification?: EmailClassification
  createdAt: number
  sentAt?: number
}
