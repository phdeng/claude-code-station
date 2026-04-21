import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppDeps } from '../app'
import { SESSION_COOKIE } from '../middleware/auth'

const loginBody = z.object({ password: z.string().min(1) })

export function registerAuthRoutes(app: FastifyInstance, deps: AppDeps) {
  app.post('/api/auth/login', async (req, reply) => {
    const parsed = loginBody.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: { code: 'invalid_body', message: parsed.error.message } })
    }
    const ip = req.ip ?? '127.0.0.1'
    const result = await deps.authSvc.login(parsed.data.password, ip)
    if (!result.ok) {
      return reply.code(result.error === 'locked' ? 429 : 401).send({
        error: { code: result.error ?? 'unauthorized', message: 'invalid credentials' },
        retryAfterSec: result.retryAfterSec,
      })
    }
    return reply
      .setCookie(SESSION_COOKIE, result.token!, {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        expires: new Date(result.expiresAt!),
      })
      .send({ expiresAt: result.expiresAt })
  })

  app.post('/api/auth/logout', async (req, reply) => {
    const token = (req.cookies as Record<string, string | undefined>)?.[SESSION_COOKIE]
    if (token) deps.authSvc.logout(token)
    return reply.clearCookie(SESSION_COOKIE, { path: '/' }).send({ ok: true })
  })

  app.get('/api/auth/me', async (req) => {
    const token = (req.cookies as Record<string, string | undefined>)?.[SESSION_COOKIE]
    return { authenticated: !!token && deps.authSvc.verify(token) }
  })
}
