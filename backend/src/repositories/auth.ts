import type { Database } from 'better-sqlite3'
import { nanoid } from 'nanoid'

export interface AuthSession {
  token: string
  expiresAt: number
  createdAt: number
  lastUsedAt: number
}

export class AuthRepo {
  constructor(private db: Database) {}

  create(lifetimeHours: number): AuthSession {
    const now = Date.now()
    const session: AuthSession = {
      token: nanoid(32),
      expiresAt: now + lifetimeHours * 3600_000,
      createdAt: now,
      lastUsedAt: now,
    }
    this.db
      .prepare(
        `INSERT INTO auth_sessions (token, expires_at, created_at, last_used_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(session.token, session.expiresAt, session.createdAt, session.lastUsedAt)
    return session
  }

  findValid(token: string): AuthSession | undefined {
    const row = this.db
      .prepare<[string, number], AuthSession>(
        `SELECT token, expires_at as expiresAt, created_at as createdAt, last_used_at as lastUsedAt
         FROM auth_sessions WHERE token = ? AND expires_at > ?`,
      )
      .get(token, Date.now())
    return row
  }

  touch(token: string) {
    this.db
      .prepare(`UPDATE auth_sessions SET last_used_at = ? WHERE token = ?`)
      .run(Date.now(), token)
  }

  revoke(token: string) {
    this.db.prepare(`DELETE FROM auth_sessions WHERE token = ?`).run(token)
  }

  pruneExpired() {
    this.db.prepare(`DELETE FROM auth_sessions WHERE expires_at < ?`).run(Date.now())
  }
}
