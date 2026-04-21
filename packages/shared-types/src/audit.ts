export type AuditEvent =
  | 'auth.login_success'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'email.rejected'
  | 'email.sent'
  | 'email.send_rejected'
  | 'job.spawned'
  | 'job.done'
  | 'job.failed'
  | 'job.cancelled'
  | 'settings.changed'
  | 'hook.rejected'
  | 'hook.ignored'
  | 'integration.enabled'
  | 'integration.disabled'
  | 'project.discovered'
  | 'project.missing'

export interface AuditLogEntry {
  id: string
  event: AuditEvent
  detail?: Record<string, unknown>
  createdAt: number
}
