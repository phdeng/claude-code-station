import { promises as fs } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { homedir } from 'node:os'
import type { Project } from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import { logger } from '../infra/logger'
import { eventBus } from '../infra/eventBus'
import { config } from '../config'

const STATION_VERSION = config.version

const CLAUDE_HOME = resolve(homedir(), '.claude')
const GLOBAL_SETTINGS = resolve(CLAUDE_HOME, 'settings.json')
const STATION_HOOK_DIR = resolve(CLAUDE_HOME, 'station/hook')
const STATION_HOOK_FILE = resolve(STATION_HOOK_DIR, 'notify.js')
const STATION_RUNTIME_FILE = resolve(CLAUDE_HOME, 'station/runtime.json')

const NOTIFY_JS = `#!/usr/bin/env node
// Claude Code Station · auto-generated (do not edit)
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const CONFIG_FILE = path.join(os.homedir(), '.claude/station/runtime.json')

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) } catch { return null }
}

async function main() {
  const config = loadConfig()
  if (!config) process.exit(0)
  let raw = ''
  for await (const chunk of process.stdin) raw += chunk
  let hookInput
  try { hookInput = JSON.parse(raw) } catch { process.exit(0) }
  const body = JSON.stringify(hookInput)
  const req = http.request({
    host: '127.0.0.1',
    port: config.port,
    path: '/api/hook/notify',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Station-Token': config.hookToken,
      'Content-Length': Buffer.byteLength(body),
    },
    timeout: 5000,
  }, (res) => { res.resume(); res.on('end', () => process.exit(0)) })
  req.on('error', () => process.exit(0))
  req.on('timeout', () => { req.destroy(); process.exit(0) })
  req.write(body)
  req.end()
}
main().catch(() => process.exit(0))
`

const PLAYWRIGHT_MCP = {
  command: 'npx',
  args: ['-y', '@playwright/mcp@latest'],
} as const

const WEB_PREVIEW_SKILL = `---
name: web-preview-reporter
description: Use this skill when finishing any task that produces visible UI/web changes. Capture a screenshot using Playwright MCP, save to disk, mention the file path using [SHOT: path] marker in final response.
---

# Web Preview Reporter

When you finish a task with visible UI changes, capture a screenshot and embed a [SHOT: path] marker so the email notification attaches it.

## Steps
1. Find or start the dev server
2. Capture via Playwright MCP (browser_navigate, browser_take_screenshot);save to ./screenshots/preview-<timestamp>.png
3. In your final response, include on its own line: [SHOT: ./screenshots/preview-1729800000.png]

## Skip this skill when
- Pure backend/API work (no visual output)
- CLI tools, scripts, refactoring, tests
- Documentation/READMEs
- User explicitly said "no screenshots"
`

const STATION_COLLABORATOR_SKILL = `---
name: station-collaborator
description: Use this skill whenever STATION_TASK_ID env var is present. Follow Station output conventions for task tracking.
---

# Station Task Collaborator

## 1. Output progress markers
[PROGRESS: starting]
[PROGRESS: <brief description>]
[PROGRESS: completed]
[PROGRESS: blocked: <reason>]

## 2. End with clear summary
- What was accomplished (or why blocked)
- Files modified
- Follow-up actions

## 3. Screenshot markers
For UI changes, follow web-preview-reporter skill: [SHOT: ./screenshots/xxx.png]

## 4. Never ask for user clarification mid-task
User is not at terminal. If ambiguous: make assumption, state it, don't ask.

## 5. Handle failures gracefully
At most 2 reasonable fixes, then stop: [PROGRESS: blocked: <error summary>]
`

export class ProjectIntegrationService {
  constructor(
    private repos: Repositories,
    private getHookToken: () => string,
    private getPort: () => number,
  ) {}

  async ensureGlobalInstalled(): Promise<void> {
    // 写 notify.js
    await fs.mkdir(STATION_HOOK_DIR, { recursive: true })
    await fs.writeFile(STATION_HOOK_FILE, NOTIFY_JS, { encoding: 'utf8', mode: 0o755 })

    // 写 runtime.json(被 notify.js 读取)
    await fs.writeFile(
      STATION_RUNTIME_FILE,
      JSON.stringify({ port: this.getPort(), hookToken: this.getHookToken() }, null, 2),
      'utf8',
    )

    // 注入/更新 settings.json 里的 Station hook
    const settings = await readJsonIfExists<Record<string, unknown>>(GLOBAL_SETTINGS) ?? {}
    const hooks = (settings.hooks as Record<string, unknown>) ?? {}
    const stopArr = (hooks.Stop as Array<Record<string, unknown>>) ?? []

    const filtered = stopArr.filter((h) => !h._station_managed)
    filtered.push({
      matcher: '',
      _station_managed: true,
      _station_version: STATION_VERSION,
      hooks: [
        { type: 'command', command: `node ${STATION_HOOK_FILE}`, timeout: 10 },
      ],
    })

    hooks.Stop = filtered
    settings.hooks = hooks

    await fs.mkdir(dirname(GLOBAL_SETTINGS), { recursive: true })
    await fs.writeFile(GLOBAL_SETTINGS, JSON.stringify(settings, null, 2) + '\n', 'utf8')
    logger.info('integration · global hook installed/updated')
  }

  async enableForProject(project: Project): Promise<void> {
    // .mcp.json
    const mcpPath = resolve(project.path, '.mcp.json')
    const mcp =
      (await readJsonIfExists<Record<string, unknown>>(mcpPath)) ?? ({ mcpServers: {} } as Record<string, unknown>)
    const mcpServers = (mcp.mcpServers as Record<string, unknown>) ?? {}
    if (!mcpServers.playwright) mcpServers.playwright = PLAYWRIGHT_MCP
    mcp.mcpServers = mcpServers
    const managedList = (mcp._station_managed_servers as string[] | undefined) ?? []
    if (!managedList.includes('playwright')) managedList.push('playwright')
    mcp._station_managed_servers = managedList
    mcp._station_version = STATION_VERSION
    await fs.writeFile(mcpPath, JSON.stringify(mcp, null, 2) + '\n', 'utf8').catch((err) => {
      logger.warn({ err, path: project.path }, 'could not write .mcp.json(项目目录可能不存在)')
    })

    // Skills
    await writeSkill(project.path, 'web-preview-reporter', WEB_PREVIEW_SKILL)
    await writeSkill(project.path, 'station-collaborator', STATION_COLLABORATOR_SKILL)

    this.repos.projects.update(project.id, {
      integrationEnabled: true,
      integrationVersion: STATION_VERSION,
      integrationInstalledAt: Date.now(),
    })
    this.repos.audit.log('integration.enabled', { projectId: project.id, version: STATION_VERSION })
    eventBus.emitTyped('integration:changed', { projectId: project.id, enabled: true })
    logger.info({ projectId: project.id }, 'integration · enabled for project')
  }

  async disableForProject(project: Project): Promise<void> {
    const mcpPath = resolve(project.path, '.mcp.json')
    const mcp = await readJsonIfExists<Record<string, unknown>>(mcpPath)
    if (mcp) {
      const mcpServers = (mcp.mcpServers as Record<string, unknown>) ?? {}
      delete mcpServers.playwright
      delete mcp._station_managed_servers
      delete mcp._station_version
      mcp.mcpServers = mcpServers
      await fs.writeFile(mcpPath, JSON.stringify(mcp, null, 2) + '\n', 'utf8')
    }
    // Skills 保留文件(对团队有分享价值),仅标记 DB 层禁用

    this.repos.projects.update(project.id, {
      integrationEnabled: false,
    })
    this.repos.audit.log('integration.disabled', { projectId: project.id })
    eventBus.emitTyped('integration:changed', { projectId: project.id, enabled: false })
  }
}

async function readJsonIfExists<T>(path: string): Promise<T | undefined> {
  try {
    const text = await fs.readFile(path, 'utf8')
    return JSON.parse(text) as T
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw err
  }
}

async function writeSkill(projectPath: string, name: string, content: string) {
  const dir = resolve(projectPath, '.claude/skills', name)
  try {
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(resolve(dir, 'SKILL.md'), content, 'utf8')
  } catch (err) {
    logger.warn({ err, name }, 'writeSkill failed(项目目录可能不存在)')
  }
}
