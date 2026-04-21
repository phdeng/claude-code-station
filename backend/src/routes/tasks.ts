import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppDeps } from '../app'
import type { TaskStatus } from '@cc-station/shared-types'

const createBody = z.object({
  title: z.string().min(1).max(200),
  prompt: z.string().min(1),
  projectId: z.string().min(1),
  urgency: z.enum(['urgent', 'normal']).optional(),
})

const patchBody = z.object({
  title: z.string().optional(),
  prompt: z.string().optional(),
  urgency: z.enum(['urgent', 'normal']).optional(),
})

const statusBody = z.object({
  status: z.enum(['pending', 'running', 'done', 'failed', 'cancelled']),
})

const rerunBody = z.object({ feedback: z.string().optional() })

const listQuery = z.object({
  status: z.enum(['pending', 'running', 'done', 'failed', 'cancelled']).optional(),
  projectId: z.string().optional(),
})

export function registerTaskRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/tasks', async (req, reply) => {
    const q = listQuery.safeParse(req.query)
    if (!q.success) return reply.code(400).send({ error: { code: 'bad_query', message: q.error.message } })
    const tasks = deps.repos.tasks.findAll(q.data as { status?: TaskStatus; projectId?: string })
    return tasks
  })

  app.get('/api/tasks/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const task = deps.repos.tasks.findById(id, { withLogs: true })
    if (!task) return reply.code(404).send({ error: { code: 'not_found' } })
    return task
  })

  app.post('/api/tasks', async (req, reply) => {
    const parsed = createBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: { code: 'invalid_body', message: parsed.error.message } })
    const project = deps.repos.projects.findById(parsed.data.projectId)
    if (!project) return reply.code(400).send({ error: { code: 'invalid_project' } })
    const task = deps.taskSvc.createTask(parsed.data)
    return task
  })

  app.patch('/api/tasks/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const parsed = patchBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: { code: 'invalid_body' } })
    const updated = deps.repos.tasks.update(id, parsed.data)
    if (!updated) return reply.code(404).send({ error: { code: 'not_found' } })
    return updated
  })

  app.patch('/api/tasks/:id/status', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const parsed = statusBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: { code: 'invalid_body' } })
    const task = deps.taskSvc.updateStatus(id, parsed.data.status)
    if (!task) return reply.code(404).send({ error: { code: 'not_found' } })
    return task
  })

  app.post('/api/tasks/:id/rerun', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const parsed = rerunBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: { code: 'invalid_body' } })
    const task = deps.taskSvc.rerun(id, parsed.data.feedback)
    if (!task) return reply.code(404).send({ error: { code: 'not_found' } })
    return task
  })

  app.delete('/api/tasks/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const task = deps.taskSvc.softDelete(id)
    if (!task) return reply.code(404).send({ error: { code: 'not_found' } })
    return task
  })

  app.post('/api/tasks/:id/restore', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const task = deps.taskSvc.restore(id)
    if (!task) return reply.code(404).send({ error: { code: 'not_found' } })
    return task
  })
}
