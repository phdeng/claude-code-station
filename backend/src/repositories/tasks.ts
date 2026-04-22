import type { Database } from 'better-sqlite3'
import type { Task, TaskStatus } from '@cc-station/shared-types'
import { rowToTask, type TaskRow, type TaskLogRow, rowToTaskLog } from './mappers'

export class TasksRepo {
  constructor(private db: Database) {}

  findAll(filter: { status?: TaskStatus; projectId?: string; includeDeleted?: boolean } = {}): Task[] {
    const clauses: string[] = []
    const params: unknown[] = []
    if (!filter.includeDeleted) clauses.push(`deleted_at IS NULL`)
    if (filter.status) {
      clauses.push(`status = ?`)
      params.push(filter.status)
    }
    if (filter.projectId) {
      clauses.push(`project_id = ?`)
      params.push(filter.projectId)
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const rows = this.db
      .prepare<unknown[], TaskRow>(
        `SELECT * FROM tasks ${where}
         ORDER BY CASE urgency WHEN 'urgent' THEN 0 ELSE 1 END, created_at DESC`,
      )
      .all(...params)
    return rows.map((r) => rowToTask(r))
  }

  findById(id: string, opts: { withLogs?: boolean; withTurns?: boolean } = {}): Task | undefined {
    const row = this.db
      .prepare<[string], TaskRow>(`SELECT * FROM tasks WHERE id = ?`)
      .get(id)
    if (!row) return undefined
    let logs
    if (opts.withLogs) {
      const logRows = this.db
        .prepare<[string], TaskLogRow>(
          `SELECT * FROM task_logs WHERE task_id = ? ORDER BY created_at, id LIMIT 1000`,
        )
        .all(id)
      logs = logRows.map(rowToTaskLog)
    }
    return rowToTask(row, { logs })
  }

  insert(t: Task): Task {
    this.db
      .prepare(
        `INSERT INTO tasks (
          id, title, prompt, project_id, status, urgency, source,
          source_email_id, source_wechat_message_id, notify_channel,
          parent_task_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        t.id,
        t.title,
        t.prompt,
        t.projectId,
        t.status,
        t.urgency,
        t.source,
        t.sourceEmailId ?? null,
        t.sourceWechatMessageId ?? null,
        t.notifyChannel ?? null,
        t.parentTaskId ?? null,
        t.createdAt,
        t.updatedAt,
      )
    return t
  }

  /** 原子占坑:只有当前 status=pending 才能变 running,并写 worker_pid/started_at */
  claim(taskId: string, workerPid: number): boolean {
    const now = Date.now()
    const result = this.db
      .prepare(
        `UPDATE tasks
         SET status = 'running', worker_pid = ?, started_at = ?, updated_at = ?
         WHERE id = ? AND status = 'pending' AND deleted_at IS NULL`,
      )
      .run(workerPid, now, now, taskId)
    return result.changes > 0
  }

  /** 根据 (urgency, created_at) 取下一个 pending(Worker 用) */
  nextPending(projectId: string): Task | undefined {
    const row = this.db
      .prepare<[string], TaskRow>(
        `SELECT * FROM tasks
         WHERE status = 'pending' AND project_id = ? AND deleted_at IS NULL
         ORDER BY CASE urgency WHEN 'urgent' THEN 0 ELSE 1 END, created_at ASC
         LIMIT 1`,
      )
      .get(projectId)
    return row ? rowToTask(row) : undefined
  }

  updateStatus(id: string, status: TaskStatus, extra: Partial<Task> = {}): Task | undefined {
    const now = Date.now()
    const completedAt =
      status === 'done' || status === 'failed' || status === 'cancelled'
        ? extra.completedAt ?? now
        : extra.completedAt ?? null
    const exitCode = extra.exitCode ?? null
    const error = extra.error ?? null
    this.db
      .prepare(
        `UPDATE tasks
         SET status = ?, completed_at = ?, exit_code = ?, error = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(status, completedAt, exitCode, error, now, id)
    return this.findById(id)
  }

  update(id: string, patch: Partial<Task>): Task | undefined {
    const current = this.findById(id)
    if (!current) return undefined
    const next: Task = { ...current, ...patch, updatedAt: Date.now() }
    this.db
      .prepare(
        `UPDATE tasks SET
          title = ?, prompt = ?, urgency = ?,
          error = ?, updated_at = ?, deleted_at = ?
        WHERE id = ?`,
      )
      .run(
        next.title,
        next.prompt,
        next.urgency,
        next.error ?? null,
        next.updatedAt,
        next.deletedAt ?? null,
        id,
      )
    return next
  }

  softDelete(id: string) {
    this.db
      .prepare(`UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?`)
      .run(Date.now(), Date.now(), id)
  }

  restore(id: string) {
    this.db
      .prepare(`UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ?`)
      .run(Date.now(), id)
  }

  /** 启动时把 running 转 failed(崩溃恢复) */
  recoverRunningTasks(): number {
    const now = Date.now()
    const result = this.db
      .prepare(
        `UPDATE tasks
         SET status = 'failed', error = 'station_restarted', completed_at = ?, updated_at = ?
         WHERE status = 'running'`,
      )
      .run(now, now)
    return result.changes
  }

  countByStatus(): Record<TaskStatus, number> {
    const rows = this.db
      .prepare<[], { status: TaskStatus; n: number }>(
        `SELECT status, COUNT(*) as n FROM tasks WHERE deleted_at IS NULL GROUP BY status`,
      )
      .all()
    const counts: Record<TaskStatus, number> = {
      pending: 0,
      running: 0,
      done: 0,
      failed: 0,
      cancelled: 0,
    }
    for (const r of rows) counts[r.status] = r.n
    return counts
  }
}
