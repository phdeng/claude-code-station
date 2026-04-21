import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppDeps } from '../app'
import { config } from '../config'

export function registerSystemRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/system/health', async () => ({
    ok: true,
    version: config.version,
    uptime: process.uptime(),
    mock: deps.infra.isMocked,
    now: Date.now(),
  }))

  app.get('/api/system/audit', async (req) => {
    const q = z
      .object({ event: z.string().optional(), limit: z.coerce.number().optional() })
      .safeParse(req.query)
    const filter = q.success ? q.data : {}
    return deps.repos.audit.findRecent(filter)
  })

  app.post('/api/system/test-email', async (_req, reply) => {
    const smtpOk = await deps.infra.smtp.verify().catch(() => false)
    const imapOk = await deps.infra.imap.verify().catch(() => false)
    return reply.send({ smtp: smtpOk, imap: imapOk, mock: deps.infra.isMocked })
  })

  /**
   * 开发辅助:mock 模式下注入一封入件(stage 1 避免对 CLI 的依赖)
   */
  app.post('/api/system/dev/inject-email', async (req, reply) => {
    if (!deps.infra.isMocked.imap) {
      return reply.code(400).send({ error: { code: 'not_mocked', message: 'IMAP 未走 mock,无法注入' } })
    }
    const body = req.body as {
      from?: string
      to?: string
      subject?: string
      bodyText?: string
    }
    if (!body?.from || !body?.subject || !body?.bodyText) {
      return reply.code(400).send({ error: { code: 'invalid_body' } })
    }
    const { injectMockEmail } = await import('../infra/imapClient.mock')
    const mail = injectMockEmail({
      from: body.from,
      to: body.to ?? deps.settingsSvc.get().email.station.address,
      subject: body.subject,
      bodyText: body.bodyText,
    })
    return { imapUid: mail.imapUid }
  })
}
