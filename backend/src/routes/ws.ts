import type { FastifyInstance } from 'fastify'
import type { AppDeps } from '../app'
import { eventBus } from '../infra/eventBus'
import { SESSION_COOKIE } from '../middleware/auth'

interface MinimalWs {
  send: (data: string) => void
  close: (code?: number, reason?: string) => void
  on: (event: string, listener: () => void) => void
}

export function registerWebSocket(app: FastifyInstance, deps: AppDeps) {
  app.get('/ws', { websocket: true }, (connection: MinimalWs, req) => {
    // 认证:从 cookie 读 session
    const cookieHeader = req.headers.cookie ?? ''
    const match = cookieHeader.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${SESSION_COOKIE}=`))
    const token = match ? match.slice(SESSION_COOKIE.length + 1) : ''
    if (!token || !deps.authSvc.verify(token)) {
      connection.close(4401, 'unauthorized')
      return
    }

    const listener = (msg: unknown) => {
      try {
        connection.send(JSON.stringify(msg))
      } catch {
        /* closed */
      }
    }
    eventBus.onAny(listener as Parameters<typeof eventBus.onAny>[0])

    connection.on('close', () => {
      eventBus.off('*', listener)
    })
  })
}
