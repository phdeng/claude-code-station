import type { FastifyInstance } from 'fastify'
import type { AppDeps } from '../app'

export function registerWorkerRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/workers', async () => deps.workerPool.getStates())
}
