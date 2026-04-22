import type {
  Task,
  Project,
  Email,
  TaskLog,
  TaskTurn,
  AuditLogEntry,
  EmailClassification,
  ProjectStatus,
  TaskStatus,
  TaskUrgency,
  TaskSource,
  EmailDirection,
  EmailSmtpStatus,
  AuditEvent,
  WechatMessage,
  WechatDirection,
  WechatMessageType,
  WechatSendStatus,
  WechatMediaRef,
  NotifyChannel,
} from '@cc-station/shared-types'

function parseJson<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string' || !v) return fallback
  try {
    return JSON.parse(v) as T
  } catch {
    return fallback
  }
}

function bool(v: unknown): boolean {
  return v === 1 || v === true
}

function nullToUndef<T>(v: T | null): T | undefined {
  return v === null ? undefined : v
}

export interface ProjectRow {
  id: string
  path: string
  name: string
  claude_project_dir: string
  status: ProjectStatus
  color: string
  tags: string
  description: string | null
  session_count: number
  last_claude_activity_at: number | null
  worker_enabled: number
  integration_enabled: number
  integration_version: string | null
  integration_installed_at: number | null
  discovered_at: number
  updated_at: number
}

export function rowToProject(row: ProjectRow): Project {
  return {
    id: row.id,
    path: row.path,
    name: row.name,
    claudeProjectDir: row.claude_project_dir,
    status: row.status,
    color: row.color,
    tags: parseJson<string[]>(row.tags, []),
    description: nullToUndef(row.description),
    sessionCount: row.session_count,
    lastClaudeActivityAt: nullToUndef(row.last_claude_activity_at),
    workerEnabled: bool(row.worker_enabled),
    integrationEnabled: bool(row.integration_enabled),
    integrationVersion: nullToUndef(row.integration_version),
    integrationInstalledAt: nullToUndef(row.integration_installed_at),
    discoveredAt: row.discovered_at,
    updatedAt: row.updated_at,
  }
}

export interface TaskRow {
  id: string
  title: string
  prompt: string
  project_id: string
  status: TaskStatus
  urgency: TaskUrgency
  source: TaskSource
  source_email_id: string | null
  source_wechat_message_id: string | null
  notify_channel: NotifyChannel | null
  parent_task_id: string | null
  llm_classification: string | null
  worker_pid: number | null
  started_at: number | null
  completed_at: number | null
  exit_code: number | null
  error: string | null
  created_at: number
  updated_at: number
  deleted_at: number | null
}

export function rowToTask(
  row: TaskRow,
  opts: { logs?: TaskLog[]; turns?: TaskTurn[] } = {},
): Task {
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    projectId: row.project_id,
    status: row.status,
    urgency: row.urgency,
    source: row.source,
    parentTaskId: nullToUndef(row.parent_task_id),
    sourceEmailId: nullToUndef(row.source_email_id),
    sourceWechatMessageId: nullToUndef(row.source_wechat_message_id),
    notifyChannel: nullToUndef(row.notify_channel),
    startedAt: nullToUndef(row.started_at),
    completedAt: nullToUndef(row.completed_at),
    exitCode: nullToUndef(row.exit_code),
    error: nullToUndef(row.error),
    logs: opts.logs ?? [],
    turns: opts.turns ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: nullToUndef(row.deleted_at),
  }
}

export interface WechatMessageRow {
  id: string
  direction: WechatDirection
  wx_user_id: string
  type: WechatMessageType
  text: string
  media: string | null
  context_token: string | null
  quoted_message_id: string | null
  project_id: string | null
  task_id: string | null
  send_status: WechatSendStatus | null
  error: string | null
  classification: string | null
  created_at: number
  sent_at: number | null
  deleted_at: number | null
  reply_message_id: string | null
}

export function rowToWechatMessage(row: WechatMessageRow): WechatMessage {
  return {
    id: row.id,
    direction: row.direction,
    wxUserId: row.wx_user_id,
    type: row.type,
    text: row.text,
    media: row.media ? parseJson<WechatMediaRef[]>(row.media, []) : undefined,
    contextToken: nullToUndef(row.context_token),
    quotedMessageId: nullToUndef(row.quoted_message_id),
    projectId: nullToUndef(row.project_id),
    taskId: nullToUndef(row.task_id),
    sendStatus: nullToUndef(row.send_status),
    error: nullToUndef(row.error),
    classification: row.classification
      ? parseJson<EmailClassification | undefined>(row.classification, undefined)
      : undefined,
    createdAt: row.created_at,
    sentAt: nullToUndef(row.sent_at),
    deletedAt: nullToUndef(row.deleted_at),
    replyMessageId: nullToUndef(row.reply_message_id),
  }
}

export interface EmailRow {
  id: string
  direction: EmailDirection
  project_id: string | null
  task_id: string | null
  digest_task_ids: string | null
  from_addr: string
  to_addr: string
  subject: string
  body_text: string | null
  body_html: string | null
  smtp_status: EmailSmtpStatus | null
  error: string | null
  classification: string | null
  created_at: number
  sent_at: number | null
}

export function rowToEmail(row: EmailRow): Email {
  return {
    id: row.id,
    direction: row.direction,
    projectId: nullToUndef(row.project_id),
    taskId: nullToUndef(row.task_id),
    digestTaskIds: row.digest_task_ids ? parseJson<string[]>(row.digest_task_ids, []) : undefined,
    fromAddr: row.from_addr,
    toAddr: row.to_addr,
    subject: row.subject,
    bodyText: row.body_text ?? '',
    bodyHtml: nullToUndef(row.body_html),
    smtpStatus: nullToUndef(row.smtp_status),
    error: nullToUndef(row.error),
    classification: row.classification
      ? parseJson<EmailClassification | undefined>(row.classification, undefined)
      : undefined,
    createdAt: row.created_at,
    sentAt: nullToUndef(row.sent_at),
  }
}

export interface TaskLogRow {
  id: number
  task_id: string
  stream: 'stdout' | 'stderr'
  content: string
  created_at: number
}

export function rowToTaskLog(row: TaskLogRow): TaskLog {
  return {
    id: String(row.id),
    stream: row.stream,
    content: row.content,
    createdAt: row.created_at,
  }
}

export interface TurnRow {
  id: string
  session_id: string
  task_id: string | null
  text: string
  transcript_path: string | null
  created_at: number
}

export function rowToTurn(row: TurnRow, screenshots?: string[]): TaskTurn {
  return {
    id: row.id,
    text: row.text,
    screenshots,
    createdAt: row.created_at,
  }
}

export interface AuditRow {
  id: string
  event: AuditEvent
  detail: string | null
  created_at: number
}

export function rowToAudit(row: AuditRow): AuditLogEntry {
  return {
    id: row.id,
    event: row.event,
    detail: row.detail ? parseJson<Record<string, unknown>>(row.detail, {}) : undefined,
    createdAt: row.created_at,
  }
}
