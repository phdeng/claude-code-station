import type { Database } from 'better-sqlite3'
import type { TaskTurn } from '@cc-station/shared-types'
import { rowToTurn, type TurnRow } from './mappers'

export class TurnsRepo {
  constructor(private db: Database) {}

  insert(turn: {
    id: string
    sessionId: string
    taskId?: string
    text: string
    transcriptPath?: string
    createdAt: number
  }) {
    this.db
      .prepare(
        `INSERT INTO turns (id, session_id, task_id, text, transcript_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        turn.id,
        turn.sessionId,
        turn.taskId ?? null,
        turn.text,
        turn.transcriptPath ?? null,
        turn.createdAt,
      )
  }

  findByTaskId(taskId: string): TaskTurn[] {
    const rows = this.db
      .prepare<[string], TurnRow>(
        `SELECT * FROM turns WHERE task_id = ? ORDER BY created_at DESC`,
      )
      .all(taskId)
    return rows.map((r) => rowToTurn(r))
  }
}
