import type { Database } from 'better-sqlite3'
import type { Settings } from '@cc-station/shared-types'

const ROOT_KEY = 'all'

export class SettingsRepo {
  constructor(private db: Database) {}

  /**
   * 原型 MVP 策略:单 JSON blob 存完整 Settings。
   * 后续若需按 key 细粒度变更事件,再拆为逐 key 存储。
   */
  get(): Settings | undefined {
    const row = this.db
      .prepare<[string], { value: string }>(
        `SELECT value FROM settings WHERE key = ?`,
      )
      .get(ROOT_KEY)
    if (!row) return undefined
    try {
      return JSON.parse(row.value) as Settings
    } catch {
      return undefined
    }
  }

  set(settings: Settings) {
    const now = Date.now()
    this.db
      .prepare(
        `INSERT INTO settings (key, value, category, updated_at)
         VALUES (?, ?, 'root', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(ROOT_KEY, JSON.stringify(settings), now)
  }
}
