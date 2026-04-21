import type { Project, Task } from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import type { Infra } from '../infra'
import { ProjectWorker, type WorkerState } from './ProjectWorker'
import { logger } from '../infra/logger'

export interface TaskWorkerPoolDeps {
  repos: Repositories
  infra: Infra
  getMaxSlots: () => number
  getTaskTimeoutMs: () => number
  onEmailNotify: (task: Task, event: 'started' | 'done' | 'failed') => Promise<void>
  sendTaskReport: (task: Task, html: string) => Promise<void>
}

export class TaskWorkerPool {
  private workers = new Map<string, ProjectWorker>()
  private runningSlots = new Set<string>()
  private stopped = false

  constructor(private deps: TaskWorkerPoolDeps) {}

  async acquireSlot(projectId: string): Promise<boolean> {
    while (!this.stopped && this.runningSlots.size >= this.deps.getMaxSlots()) {
      await sleep(1000)
    }
    if (this.stopped) return false
    this.runningSlots.add(projectId)
    return true
  }

  releaseSlot(projectId: string) {
    this.runningSlots.delete(projectId)
  }

  startForProject(project: Project) {
    if (this.workers.has(project.id)) return
    const worker = new ProjectWorker(project, {
      repos: this.deps.repos,
      infra: this.deps.infra,
      acquireSlot: (pid) => this.acquireSlot(pid),
      releaseSlot: (pid) => this.releaseSlot(pid),
      taskTimeoutMs: this.deps.getTaskTimeoutMs,
      onEmailNotify: this.deps.onEmailNotify,
      sendTaskReport: this.deps.sendTaskReport,
    })
    this.workers.set(project.id, worker)
    void worker.start()
  }

  stopForProject(projectId: string) {
    const worker = this.workers.get(projectId)
    if (worker) {
      worker.stop()
      this.workers.delete(projectId)
    }
  }

  startAll(projects: Project[]) {
    for (const p of projects) {
      if (p.status === 'active' && p.workerEnabled) this.startForProject(p)
    }
    logger.info({ n: this.workers.size }, 'worker-pool · started')
  }

  stopAll() {
    this.stopped = true
    for (const w of this.workers.values()) w.stop()
    this.workers.clear()
  }

  getStates(): WorkerState[] {
    return Array.from(this.workers.values()).map((w) => w.getState())
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}
