import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppDeps } from '../app'

const patchBody = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).optional(),
  workerEnabled: z.boolean().optional(),
})

export function registerProjectRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/projects', async () => deps.repos.projects.findAll())

  app.get('/api/projects/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const p = deps.repos.projects.findById(id)
    if (!p) return reply.code(404).send({ error: { code: 'not_found' } })
    return p
  })

  app.patch('/api/projects/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const parsed = patchBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: { code: 'invalid_body' } })
    const updated = deps.repos.projects.update(id, parsed.data)
    if (!updated) return reply.code(404).send({ error: { code: 'not_found' } })
    return updated
  })

  app.post('/api/projects/rescan', async () => {
    const result = await deps.discovery.scan()
    return result
  })
}
