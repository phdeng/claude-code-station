import type { Database } from 'better-sqlite3'
import type { AuditLogEntry, AuditEvent } from '@cc-station/shared-types'
import { rowToAudit, type AuditRow } from './mappers'
import { newId } from '../utils/id'

export class AuditRepo {
  constructor(private db: Database) {}

  log(event: AuditEvent, detail?: Record<string, unknown>): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: newId('a'),
      event,
      detail,
      createdAt: Date.now(),
    }
    this.db
      .prepare(
        `INSERT INTO audit_log (id, event, detail, created_at) VALUES (?, ?, ?, ?)`,
      )
      .run(entry.id, entry.event, detail ? JSON.stringify(detail) : null, entry.createdAt)
    return entry
  }

  findRecent(filter: { event?: string; limit?: number } = {}): AuditLogEntry[] {
    const clauses: string[] = []
    const params: unknown[] = []
    if (filter.event) {
      clauses.push(`event = ?`)
      params.push(filter.event)
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const limit = filter.limit ?? 100
    const rows = this.db
      .prepare<unknown[], AuditRow>(
        `SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT ${limit}`,
      )
      .all(...params)
    return rows.map(rowToAudit)
  }
}
