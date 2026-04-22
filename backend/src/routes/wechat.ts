import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppDeps } from '../app'
import type { WechatDirection } from '@cc-station/shared-types'

const listQuery = z.object({
  direction: z.enum(['inbound', 'outbound']).optional(),
  wxUserId: z.string().optional(),
  since: z.coerce.number().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
})

const sendBody = z.object({
  projectId: z.string().min(1, 'projectId 必填(outbound 强约束)'),
  taskId: z.string().min(1, 'taskId 必填(outbound 强约束)'),
  wxUserId: z.string().min(1),
  text: z.string().min(1),
})

const injectIncomingBody = z.object({
  wxUserId: z.string().min(1),
  text: z.string().default(''),
  type: z.enum(['text', 'image', 'voice', 'file', 'video']).default('text'),
})

export function registerWechatRoutes(app: FastifyInstance, deps: AppDeps) {
  // 当前登录状态 · 含 QR / 在线时间
  app.get('/api/wechat/status', async () => {
    return deps.wechatSvc.getStatus()
  })

  // 获取 QR URL · awaiting_scan 时有,否则返回当前 status
  app.get('/api/wechat/qr', async (_req, reply) => {
    const s = deps.wechatSvc.getStatus()
    if (s.status === 'online') return { status: 'online', userId: s.loggedInUserId }
    if (!s.qr) return reply.code(409).send({ error: { code: 'qr_not_ready', status: s.status } })
    return { status: s.status, qrUrl: s.qr.url, expiresAt: s.qr.expiresAt }
  })

  app.get('/api/wechat/messages', async (req, reply) => {
    const q = listQuery.safeParse(req.query)
    if (!q.success) return reply.code(400).send({ error: { code: 'bad_query', message: q.error.message } })
    return deps.repos.wechatMessages.findAll(
      q.data as { direction?: WechatDirection; wxUserId?: string; since?: number; limit?: number },
    )
  })

  app.get('/api/wechat/messages/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id
    const m = deps.repos.wechatMessages.findById(id)
    if (!m) return reply.code(404).send({ error: { code: 'not_found' } })
    return m
  })

  /** 手动发件 · outbound 强约束 projectId + taskId */
  app.post('/api/wechat/send', async (req, reply) => {
    const parsed = sendBody.safeParse(req.body)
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
    const result = await deps.wechatSvc.sendManual(parsed.data)
    if (!result.ok) return reply.code(502).send({ error: { code: 'wechat_send_failed', message: result.error } })
    return { id: result.id, ok: true }
  })

  app.post('/api/wechat/disconnect', async () => {
    await deps.wechatSvc.stop()
    return { ok: true }
  })
  app.post('/api/wechat/reconnect', async () => {
    await deps.wechatSvc.start()
    return { ok: true }
  })

  /** 开发注入 · 仅 mock wechat 下可用 · 手动模拟一条入件 */
  app.post('/api/wechat/dev/inject-incoming', async (req, reply) => {
    if (!deps.infra.isMocked.wechat) {
      return reply.code(400).send({ error: { code: 'not_mocked', message: 'wechat 未走 mock,无法注入' } })
    }
    const parsed = injectIncomingBody.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: { code: 'invalid_body', message: parsed.error.message } })
    const { injectMockIncomingWechat } = await import('../infra/wechatClient.mock')
    const m = injectMockIncomingWechat(parsed.data)
    return { ok: true, timestamp: m.timestamp }
  })
}
