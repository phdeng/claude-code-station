import type { FastifyInstance } from 'fastify'
import type { AppDeps } from '../app'

export function registerIntegrationRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/projects/:id/integration', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const p = deps.repos.projects.findById(id)
    if (!p) return reply.code(404).send({ error: { code: 'not_found' } })
    return {
      enabled: p.integrationEnabled,
      version: p.integrationVersion,
      installedAt: p.integrationInstalledAt,
    }
  })

  app.post('/api/projects/:id/integration/enable', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const p = deps.repos.projects.findById(id)
    if (!p) return reply.code(404).send({ error: { code: 'not_found' } })
    await deps.integration.enableForProject(p)
    return deps.repos.projects.findById(id)
  })

  app.post('/api/projects/:id/integration/disable', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const p = deps.repos.projects.findById(id)
    if (!p) return reply.code(404).send({ error: { code: 'not_found' } })
    await deps.integration.disableForProject(p)
    return deps.repos.projects.findById(id)
  })

  app.post('/api/integration/global/install', async () => {
    await deps.integration.ensureGlobalInstalled()
    return { ok: true }
  })
}
