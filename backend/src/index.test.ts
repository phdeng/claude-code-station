import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { buildDeps, createApp } from './index'
import { resetDb } from './db'

describe('app · health + auth', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test'
    process.env.STATION_MOCK = '1'
    resetDb()
  })
  afterEach(() => resetDb())

  it('GET /api/system/health works without auth', async () => {
    const deps = buildDeps()
    const app = await createApp(deps)
    const res = await app.inject({ method: 'GET', url: '/api/system/health' })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.ok).toBe(true)
    expect(body.mock.claude).toBe(true)
    await app.close()
  })

  it('rejects protected routes without cookie', async () => {
    const deps = buildDeps()
    const app = await createApp(deps)
    const res = await app.inject({ method: 'GET', url: '/api/tasks' })
    expect(res.statusCode).toBe(401)
    await app.close()
  })

  it('login + session cookie + access protected route', async () => {
    const deps = buildDeps()
    const app = await createApp(deps)

    // 默认无 password hash → 允许 "cc-station"
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'cc-station' },
    })
    expect(login.statusCode).toBe(200)
    const cookie = login.cookies[0]
    expect(cookie).toBeDefined()

    const list = await app.inject({
      method: 'GET',
      url: '/api/tasks',
      cookies: { [cookie!.name]: cookie!.value },
    })
    expect(list.statusCode).toBe(200)
    expect(Array.isArray(list.json())).toBe(true)
    await app.close()
  })

  it('POST /api/emails rejects missing projectId + taskId', async () => {
    const deps = buildDeps()
    const app = await createApp(deps)

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'cc-station' },
    })
    const cookie = login.cookies[0]!

    const res = await app.inject({
      method: 'POST',
      url: '/api/emails',
      cookies: { [cookie.name]: cookie.value },
      payload: { subject: 'hi', bodyText: 'hi' }, // 缺 projectId + taskId
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('outbound_missing_association')
    await app.close()
  })
})
