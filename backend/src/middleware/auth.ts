import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AuthService } from '../services/AuthService'

const SESSION_COOKIE = 'station-session'

const PUBLIC_PATHS = new Set([
  '/',
  '/api/auth/login',
  '/api/auth/me',
  '/api/system/health',
])

function isPublic(url: string): boolean {
  const path = url.split('?')[0] ?? '/'
  if (PUBLIC_PATHS.has(path)) return true
  // Hook 端点走 token 验证(在路由内完成),不走 cookie
  if (path === '/api/hook/notify') return true
  return false
}

export function registerAuthGuard(
  app: { addHook: Function },
  authSvc: AuthService,
) {
  app.addHook('preHandler', async (req: FastifyRequest, reply: FastifyReply) => {
    if (isPublic(req.url)) return
    if (req.url.startsWith('/ws')) return // WS 认证在 handler 里做

    const token = (req.cookies as Record<string, string | undefined>)?.[SESSION_COOKIE]
    if (!token || !authSvc.verify(token)) {
      void reply.code(401).send({ error: { code: 'unauthorized', message: '未登录或 session 过期' } })
    }
  })
}

export { SESSION_COOKIE }
