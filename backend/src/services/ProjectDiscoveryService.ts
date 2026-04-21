import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import type { Project } from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import { newId } from '../utils/id'
import { logger } from '../infra/logger'
import { eventBus } from '../infra/eventBus'
import { presetColor } from '../utils/color'

const CLAUDE_PROJECTS_DIR = resolve(homedir(), '.claude/projects')

export class ProjectDiscoveryService {
  private timer: NodeJS.Timeout | null = null

  constructor(
    private repos: Repositories,
    private getIntervalMs: () => number,
  ) {}

  async scan(): Promise<{ added: number; updated: number; missing: number }> {
    let entries: string[]
    try {
      entries = await fs.readdir(CLAUDE_PROJECTS_DIR)
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'ENOENT') return { added: 0, updated: 0, missing: 0 }
      throw err
    }

    const now = Date.now()
    let added = 0
    let updated = 0
    let missing = 0

    const discovered = new Set<string>()

    for (const dirName of entries) {
      const fullDir = resolve(CLAUDE_PROJECTS_DIR, dirName)
      const stat = await fs.stat(fullDir).catch(() => null)
      if (!stat?.isDirectory()) continue

      const decodedPath = await this.resolvePath(fullDir, dirName)
      if (!decodedPath) continue
      discovered.add(decodedPath)

      const sessionFiles = await fs
        .readdir(fullDir)
        .then((files) => files.filter((f) => f.endsWith('.jsonl')))
        .catch(() => [])
      const sessionCount = sessionFiles.length

      const stillExists = await fs.stat(decodedPath).then((s) => s.isDirectory()).catch(() => false)
      const status = stillExists ? 'active' : 'missing'

      const existing = this.repos.projects.findByPath(decodedPath)
      if (existing) {
        this.repos.projects.update(existing.id, {
          status,
          sessionCount,
          lastClaudeActivityAt: now,
          updatedAt: now,
        })
        if (existing.status !== status) {
          updated += 1
          if (status === 'missing') eventBus.emitTyped('project:missing', { projectId: existing.id })
        }
      } else {
        const project: Project = {
          id: newId('project'),
          name: this.deriveName(decodedPath),
          path: decodedPath,
          claudeProjectDir: dirName,
          status,
          color: presetColor(decodedPath),
          tags: [],
          sessionCount,
          lastClaudeActivityAt: now,
          workerEnabled: true,
          integrationEnabled: false,
          discoveredAt: now,
          updatedAt: now,
        }
        this.repos.projects.insert(project)
        this.repos.audit.log('project.discovered', { path: decodedPath })
        eventBus.emitTyped('project:discovered', { project })
        added += 1
      }
    }

    // 对 DB 中存在但本次扫描未发现的项目标记 missing
    for (const p of this.repos.projects.findAll()) {
      if (!discovered.has(p.path) && p.status === 'active') {
        this.repos.projects.updateStatus(p.id, 'missing')
        missing += 1
        this.repos.audit.log('project.missing', { projectId: p.id, path: p.path })
        eventBus.emitTyped('project:missing', { projectId: p.id })
      }
    }

    logger.info({ added, updated, missing }, 'project discovery · scan complete')
    return { added, updated, missing }
  }

  startPeriodic() {
    const run = async () => {
      try {
        await this.scan()
      } catch (err) {
        logger.error({ err }, 'project discovery · periodic scan failed')
      }
      if (!this.stopped) {
        this.timer = setTimeout(run, this.getIntervalMs())
      }
    }
    run()
  }

  private stopped = false
  stop() {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
  }

  /**
   * 解析目录名 "-Users-me-my-app" → 真实 cwd。
   * 优先读 session jsonl 第一行的 cwd 字段(最可靠);失败再走朴素反推。
   */
  private async resolvePath(fullDir: string, dirName: string): Promise<string | null> {
    try {
      const files = await fs.readdir(fullDir)
      const jsonl = files.find((f) => f.endsWith('.jsonl'))
      if (jsonl) {
        const content = await fs.readFile(resolve(fullDir, jsonl), 'utf8')
        const firstLine = content.split('\n').find((l) => l.trim())
        if (firstLine) {
          const obj = JSON.parse(firstLine) as { cwd?: string }
          if (typeof obj.cwd === 'string' && obj.cwd.startsWith('/')) return obj.cwd
        }
      }
    } catch {
      /* fallthrough */
    }
    // 朴素反推(-Users-me-my-app → /Users/me/my-app)—— 不可靠,只作兜底
    if (!dirName.startsWith('-')) return null
    return '/' + dirName.slice(1).replace(/-/g, '/')
  }

  private deriveName(path: string): string {
    return path.split('/').filter(Boolean).pop() ?? path
  }
}
