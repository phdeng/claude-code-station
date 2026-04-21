import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppDeps } from '../app'
import type { EmailDirection } from '@cc-station/shared-types'

const listQuery = z.object({
  direction: z.enum(['inbound', 'outbound']).optional(),
  since: z.coerce.number().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
})

const composeBody = z.object({
  projectId: z.string().min(1, 'projectId 必填(outbound 强约束)'),
  taskId: z.string().min(1, 'taskId 必填(outbound 强约束)'),
  subject: z.string().min(1),
  bodyText: z.string().min(1),
  bodyHtml: z.string().optional(),
})

export function registerEmailRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/emails', async (req, reply) => {
    const q = listQuery.safeParse(req.query)
    if (!q.success) return reply.code(400).send({ error: { code: 'bad_query', message: q.error.message } })
    return deps.repos.emails.findAll(q.data as { direction?: EmailDirection; since?: number; limit?: number })
  })

  app.get('/api/emails/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const em = deps.repos.emails.findById(id)
    if (!em) return reply.code(404).send({ error: { code: 'not_found' } })
    return em
  })

  /**
   * 手动发信:outbound 强约束 —— projectId + taskId 必填。
   * zod schema 不满足直接 400。
   */
  app.post('/api/emails', async (req, reply) => {
    const parsed = composeBody.safeParse(req.body)
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: { code: 'outbound_missing_association', message: parsed.error.message } })
    }
    const project = deps.repos.projects.findById(parsed.data.projectId)
    if (!project) return reply.code(400).send({ error: { code: 'invalid_project' } })
    const task = deps.repos.tasks.findById(parsed.data.taskId)
    if (!task) return reply.code(400).send({ error: { code: 'invalid_task' } })
    if (task.projectId !== parsed.data.projectId) {
      return reply.code(400).send({ error: { code: 'task_project_mismatch' } })
    }

    const result = await deps.emailSvc.sendTaskNotification({
      projectId: parsed.data.projectId,
      taskId: parsed.data.taskId,
      subject: parsed.data.subject,
      bodyText: parsed.data.bodyText,
      bodyHtml: parsed.data.bodyHtml,
    })
    if (!result.ok) return reply.code(502).send({ error: { code: 'smtp_failed', message: result.error } })
    return { id: result.emailId, ok: true }
  })
}
