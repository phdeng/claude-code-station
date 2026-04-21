import type { Database } from 'better-sqlite3'
import type { Email, EmailDirection, EmailSmtpStatus } from '@cc-station/shared-types'
import { rowToEmail, type EmailRow } from './mappers'

export class EmailsRepo {
  constructor(private db: Database) {}

  findAll(filter: { direction?: EmailDirection; since?: number; limit?: number } = {}): Email[] {
    const clauses: string[] = [`deleted_at IS NULL`]
    const params: unknown[] = []
    if (filter.direction) {
      clauses.push(`direction = ?`)
      params.push(filter.direction)
    }
    if (filter.since) {
      clauses.push(`created_at >= ?`)
      params.push(filter.since)
    }
    const limit = filter.limit ?? 200
    const rows = this.db
      .prepare<unknown[], EmailRow>(
        `SELECT * FROM emails WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC LIMIT ${limit}`,
      )
      .all(...params)
    return rows.map(rowToEmail)
  }

  findById(id: string): Email | undefined {
    const row = this.db
      .prepare<[string], EmailRow>(`SELECT * FROM emails WHERE id = ?`)
      .get(id)
    return row ? rowToEmail(row) : undefined
  }

  findByImapUid(uid: string): Email | undefined {
    const row = this.db
      .prepare<[string], EmailRow>(`SELECT * FROM emails WHERE imap_uid = ?`)
      .get(uid)
    return row ? rowToEmail(row) : undefined
  }

  insert(e: Email & { imapUid?: string; attachments?: unknown[] }): Email {
    this.db
      .prepare(
        `INSERT INTO emails (
          id, direction, project_id, task_id, digest_task_ids,
          from_addr, to_addr, subject, body_text, body_html,
          imap_uid, smtp_status, error, attachments, classification,
          created_at, sent_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        e.id,
        e.direction,
        e.projectId ?? null,
        e.taskId ?? null,
        e.digestTaskIds ? JSON.stringify(e.digestTaskIds) : null,
        e.fromAddr,
        e.toAddr,
        e.subject,
        e.bodyText ?? '',
        e.bodyHtml ?? null,
        e.imapUid ?? null,
        e.smtpStatus ?? null,
        e.error ?? null,
        e.attachments ? JSON.stringify(e.attachments) : null,
        e.classification ? JSON.stringify(e.classification) : null,
        e.createdAt,
        e.sentAt ?? null,
      )
    return e
  }

  updateSmtpStatus(id: string, status: EmailSmtpStatus, error?: string) {
    this.db
      .prepare(`UPDATE emails SET smtp_status = ?, error = ?, sent_at = ? WHERE id = ?`)
      .run(status, error ?? null, status === 'sent' ? Date.now() : null, id)
  }

  last24h(): Email[] {
    return this.findAll({ since: Date.now() - 24 * 3600_000 })
  }
}
