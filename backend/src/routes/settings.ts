import type { FastifyInstance } from 'fastify'
import type { AppDeps } from '../app'

export function registerSettingsRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/settings', async () => deps.settingsSvc.toPublic())

  app.patch('/api/settings', async (req, reply) => {
    if (!req.body || typeof req.body !== 'object') {
      return reply.code(400).send({ error: { code: 'invalid_body' } })
    }
    const next = deps.settingsSvc.update(req.body as Parameters<typeof deps.settingsSvc.update>[0])
    return deps.settingsSvc.toPublic(next)
  })
}
