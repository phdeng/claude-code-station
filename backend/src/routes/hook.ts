import type { FastifyInstance } from 'fastify'
import type { AppDeps } from '../app'
import { config } from '../config'

export function registerHookRoutes(app: FastifyInstance, deps: AppDeps) {
  app.post('/api/hook/notify', async (req, reply) => {
    const token = req.headers['x-station-token']
    const expected = config.auth.hookToken || 'default-token'
    if (token !== expected) {
      deps.repos.audit.log('hook.rejected', { reason: 'invalid_token' })
      return reply.code(403).send({ error: { code: 'forbidden' } })
    }
    const result = await deps.hookReceiver.handle(req.body as Parameters<typeof deps.hookReceiver.handle>[0])
    return reply.code(200).send({ ok: true, ...result })
  })
}
