import type { FastifyError, FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError, req: FastifyRequest, reply: FastifyReply) => {
    req.log.error({ err }, 'request failed')
    const status = err.statusCode ?? 500
    const code = err.code ?? 'internal_error'
    const message = err.message || '服务器内部错误'
    void reply.code(status).send({ error: { code, message } })
  })

  app.setNotFoundHandler((req, reply) => {
    void reply
      .code(404)
      .send({ error: { code: 'not_found', message: `${req.method} ${req.url} 不存在` } })
  })
}
