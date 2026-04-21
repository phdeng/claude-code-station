import type { Database } from 'better-sqlite3'
import type { Project, ProjectStatus } from '@cc-station/shared-types'
import { rowToProject, type ProjectRow } from './mappers'

export class ProjectsRepo {
  constructor(private db: Database) {}

  findAll(): Project[] {
    const rows = this.db
      .prepare<[], ProjectRow>(`SELECT * FROM projects ORDER BY updated_at DESC`)
      .all()
    return rows.map(rowToProject)
  }

  findById(id: string): Project | undefined {
    const row = this.db
      .prepare<[string], ProjectRow>(`SELECT * FROM projects WHERE id = ?`)
      .get(id)
    return row ? rowToProject(row) : undefined
  }

  findByPath(path: string): Project | undefined {
    const row = this.db
      .prepare<[string], ProjectRow>(`SELECT * FROM projects WHERE path = ?`)
      .get(path)
    return row ? rowToProject(row) : undefined
  }

  findByClaudeDir(dir: string): Project | undefined {
    const row = this.db
      .prepare<[string], ProjectRow>(`SELECT * FROM projects WHERE claude_project_dir = ?`)
      .get(dir)
    return row ? rowToProject(row) : undefined
  }

  findActive(): Project[] {
    const rows = this.db
      .prepare<[], ProjectRow>(`SELECT * FROM projects WHERE status = 'active' ORDER BY name`)
      .all()
    return rows.map(rowToProject)
  }

  insert(p: Project): Project {
    this.db
      .prepare(
        `INSERT INTO projects (
          id, path, name, claude_project_dir, status, color, tags, description,
          session_count, last_claude_activity_at, worker_enabled,
          integration_enabled, integration_version, integration_installed_at,
          discovered_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        p.id,
        p.path,
        p.name,
        p.claudeProjectDir,
        p.status,
        p.color,
        JSON.stringify(p.tags),
        p.description ?? null,
        p.sessionCount,
        p.lastClaudeActivityAt ?? null,
        p.workerEnabled ? 1 : 0,
        p.integrationEnabled ? 1 : 0,
        p.integrationVersion ?? null,
        p.integrationInstalledAt ?? null,
        p.discoveredAt,
        p.updatedAt,
      )
    return p
  }

  update(id: string, patch: Partial<Project>): Project | undefined {
    const current = this.findById(id)
    if (!current) return undefined
    const next: Project = { ...current, ...patch, updatedAt: Date.now() }
    this.db
      .prepare(
        `UPDATE projects SET
          path = ?, name = ?, status = ?, color = ?, tags = ?, description = ?,
          session_count = ?, last_claude_activity_at = ?, worker_enabled = ?,
          integration_enabled = ?, integration_version = ?, integration_installed_at = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .run(
        next.path,
        next.name,
        next.status,
        next.color,
        JSON.stringify(next.tags),
        next.description ?? null,
        next.sessionCount,
        next.lastClaudeActivityAt ?? null,
        next.workerEnabled ? 1 : 0,
        next.integrationEnabled ? 1 : 0,
        next.integrationVersion ?? null,
        next.integrationInstalledAt ?? null,
        next.updatedAt,
        id,
      )
    return next
  }

  updateStatus(id: string, status: ProjectStatus) {
    this.db
      .prepare(`UPDATE projects SET status = ?, updated_at = ? WHERE id = ?`)
      .run(status, Date.now(), id)
  }
}
