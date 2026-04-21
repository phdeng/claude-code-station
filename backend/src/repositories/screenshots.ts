import type { Database } from 'better-sqlite3'

export class ScreenshotsRepo {
  constructor(private db: Database) {}

  insert(s: {
    id: string
    turnId: string
    filePath: string
    fileSize?: number
    mimeType?: string
    createdAt: number
  }) {
    this.db
      .prepare(
        `INSERT INTO screenshots (id, turn_id, file_path, file_size, mime_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        s.id,
        s.turnId,
        s.filePath,
        s.fileSize ?? null,
        s.mimeType ?? null,
        s.createdAt,
      )
  }

  findByTurnId(turnId: string): string[] {
    const rows = this.db
      .prepare<[string], { file_path: string }>(
        `SELECT file_path FROM screenshots WHERE turn_id = ? ORDER BY created_at`,
      )
      .all(turnId)
    return rows.map((r) => r.file_path)
  }

  countByTaskId(taskId: string): number {
    const row = this.db
      .prepare<[string], { n: number }>(
        `SELECT COUNT(*) as n FROM screenshots s
         JOIN turns t ON s.turn_id = t.id
         WHERE t.task_id = ?`,
      )
      .get(taskId)
    return row?.n ?? 0
  }
}
