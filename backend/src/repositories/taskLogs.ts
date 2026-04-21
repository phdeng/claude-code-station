import type { Database } from 'better-sqlite3'

export interface TaskLogInsert {
  taskId: string
  stream: 'stdout' | 'stderr'
  content: string
  createdAt: number
}

export class TaskLogsRepo {
  constructor(private db: Database) {}

  /** 批量插入,减少 IO */
  insertBatch(logs: TaskLogInsert[]) {
    if (!logs.length) return
    const stmt = this.db.prepare(
      `INSERT INTO task_logs (task_id, stream, content, created_at) VALUES (?, ?, ?, ?)`,
    )
    const tx = this.db.transaction((arr: TaskLogInsert[]) => {
      for (const l of arr) stmt.run(l.taskId, l.stream, l.content, l.createdAt)
    })
    tx(logs)
  }
}
