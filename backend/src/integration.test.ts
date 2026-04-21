import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { buildDeps, createApp } from './index'
import { resetDb } from './db'
import { newId } from './utils/id'
import type { Project } from '@cc-station/shared-types'

describe('integration · MVP 完整闭环', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test'
    process.env.STATION_MOCK = '1'
    resetDb()
  })
  afterEach(() => resetDb())

  it('创建任务 → mock Worker 执行 → done + mock 邮件 sent', async () => {
    const deps = buildDeps()
    const app = await createApp(deps)

    // 手动注入一个项目(模拟 ProjectDiscovery 的结果)
    const now = Date.now()
    const project: Project = {
      id: newId('project'),
      name: 'test-app',
      path: '/tmp/test-app',
      claudeProjectDir: '-tmp-test-app',
      status: 'active',
      color: '#3b82f6',
      tags: ['test'],
      sessionCount: 0,
      workerEnabled: true,
      integrationEnabled: true,
      discoveredAt: now,
      updatedAt: now,
    }
    deps.repos.projects.insert(project)

    // 启动 Worker(正常 bootstrap 会自动起;测试里手动启)
    deps.workerPool.startForProject(project)

    // 登录
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'cc-station' },
    })
    expect(login.statusCode).toBe(200)
    const cookie = login.cookies[0]!

    // 创建任务
    const create = await app.inject({
      method: 'POST',
      url: '/api/tasks',
      cookies: { [cookie.name]: cookie.value },
      payload: {
        title: 'MVP smoke',
        prompt: 'run a fake task in mock mode',
        projectId: project.id,
      },
    })
    expect(create.statusCode).toBe(200)
    const task = create.json()
    expect(task.status).toBe('pending')

    // 等 Worker 处理 —— mock 耗时约 2 秒,轮询最多 15 秒
    const deadline = Date.now() + 15_000
    let final
    while (Date.now() < deadline) {
      await sleep(500)
      const res = await app.inject({
        method: 'GET',
        url: `/api/tasks/${task.id}`,
        cookies: { [cookie.name]: cookie.value },
      })
      final = res.json()
      if (final.status === 'done' || final.status === 'failed') break
    }
    expect(final?.status).toBe('done')
    expect(final?.exitCode).toBe(0)

    // Digester 把 done 缓冲到 5min 窗口,手动 flush 立即出列
    await deps.digester.flushAll()
    await sleep(100)

    // 检查 mock SMTP 是否发了 started + done 两封邮件
    const { getCapturedOutbound, clearCapturedOutbound } = await import('./infra/smtpClient.mock')
    const captured = getCapturedOutbound()
    expect(captured.length).toBeGreaterThanOrEqual(2)
    expect(captured.some((c) => c.subject.includes('Started'))).toBe(true)
    expect(captured.some((c) => c.subject.includes('Done'))).toBe(true)
    clearCapturedOutbound()

    // 验证 emails 表存了这两封 outbound 且都关联 projectId + taskId
    const emails = deps.repos.emails.findAll({ direction: 'outbound' })
    expect(emails.length).toBeGreaterThanOrEqual(2)
    for (const e of emails) {
      expect(e.projectId).toBe(project.id)
      expect(e.taskId).toBe(task.id)
    }

    deps.workerPool.stopAll()
    await app.close()
  }, 20_000)

  it('mock inbound email → 创建任务', async () => {
    const deps = buildDeps()
    const app = await createApp(deps)

    // 注入项目 + 启动 Worker + IMAP Poller
    const now = Date.now()
    const project: Project = {
      id: newId('project'),
      name: 'inbox-target',
      path: '/tmp/inbox-target',
      claudeProjectDir: '-tmp-inbox-target',
      status: 'active',
      color: '#10b981',
      tags: ['inbox'],
      sessionCount: 0,
      workerEnabled: true,
      integrationEnabled: false,
      discoveredAt: now,
      updatedAt: now,
    }
    deps.repos.projects.insert(project)
    deps.workerPool.startForProject(project)
    await deps.imapPoller.start()

    const settings = deps.settingsSvc.get()
    const token = settings.email.replyToken
    const userAddr = settings.email.user.address

    // 模拟入件(含 reply token 才能过白名单)
    const { injectMockEmail } = await import('./infra/imapClient.mock')
    injectMockEmail({
      from: userAddr,
      to: settings.email.station.address,
      subject: '紧急 · inbox-target 修个 bug',
      bodyText: `修复登录页的按钮颜色\n${token}`,
    })

    // 等分类 + 任务创建
    await sleep(1000)

    const tasks = deps.repos.tasks.findAll({ projectId: project.id })
    expect(tasks.length).toBeGreaterThanOrEqual(1)
    expect(tasks[0]!.source).toBe('email')
    expect(tasks[0]!.urgency).toBe('urgent')

    deps.workerPool.stopAll()
    await deps.imapPoller.stop()
    await app.close()
  }, 10_000)
})

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}
