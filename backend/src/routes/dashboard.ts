import type { FastifyInstance } from 'fastify'
import type { AppDeps } from '../app'

export function registerDashboardRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get('/api/dashboard/summary', async () => {
    const counts = deps.repos.tasks.countByStatus()
    const projects = deps.repos.projects.findAll()
    const emails24h = deps.repos.emails.last24h()
    const workerStates = deps.workerPool.getStates()
    const activeWorkers = workerStates.filter((w) => w.status === 'busy').length

    return {
      counts,
      activeWorkers,
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'active').length,
      emailsLast24h: emails24h.length,
      workerStates,
    }
  })
}
