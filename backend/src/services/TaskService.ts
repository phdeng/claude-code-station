import type { Task, TaskStatus, NotifyChannel } from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import { newId } from '../utils/id'
import { eventBus } from '../infra/eventBus'

export interface CreateTaskInput {
  title: string
  prompt: string
  projectId: string
  urgency?: 'urgent' | 'normal'
  source?: Task['source']
  sourceEmailId?: string
  sourceWechatMessageId?: string
  notifyChannel?: NotifyChannel
  parentTaskId?: string
}

export class TaskService {
  constructor(private repos: Repositories) {}

  createTask(input: CreateTaskInput): Task {
    const now = Date.now()
    const task: Task = {
      id: newId('task'),
      title: input.title,
      prompt: input.prompt,
      projectId: input.projectId,
      status: 'pending',
      urgency: input.urgency ?? 'normal',
      source: input.source ?? 'ui',
      parentTaskId: input.parentTaskId,
      sourceEmailId: input.sourceEmailId,
      sourceWechatMessageId: input.sourceWechatMessageId,
      notifyChannel: input.notifyChannel,
      logs: [],
      turns: [],
      createdAt: now,
      updatedAt: now,
    }
    this.repos.tasks.insert(task)
    this.repos.audit.log('job.spawned', { taskId: task.id, projectId: task.projectId, urgency: task.urgency })
    eventBus.emitTyped('task:new', { task })
    return task
  }

  cancel(id: string): Task | undefined {
    const task = this.repos.tasks.updateStatus(id, 'cancelled')
    if (task) {
      this.repos.audit.log('job.cancelled', { taskId: id })
      eventBus.emitTyped('task:updated', { task })
    }
    return task
  }

  rerun(parentId: string, feedback?: string): Task | undefined {
    const parent = this.repos.tasks.findById(parentId)
    if (!parent) return undefined
    return this.createTask({
      title: feedback ? `[打回] ${parent.title}` : `[重做] ${parent.title}`,
      prompt: feedback
        ? `${feedback}\n\n--- 原任务 ---\n${parent.prompt}`
        : parent.prompt,
      projectId: parent.projectId,
      urgency: 'urgent',
      source: 'rerun',
      parentTaskId: parent.id,
    })
  }

  softDelete(id: string): Task | undefined {
    const existing = this.repos.tasks.findById(id)
    if (!existing) return undefined
    this.repos.tasks.softDelete(id)
    const task = this.repos.tasks.findById(id)
    if (task) eventBus.emitTyped('task:updated', { task })
    return task
  }

  restore(id: string): Task | undefined {
    this.repos.tasks.restore(id)
    const task = this.repos.tasks.findById(id)
    if (task) eventBus.emitTyped('task:updated', { task })
    return task
  }

  updateStatus(id: string, status: TaskStatus, extra?: Partial<Task>): Task | undefined {
    const task = this.repos.tasks.updateStatus(id, status, extra)
    if (task) eventBus.emitTyped('task:updated', { task })
    return task
  }

  listByProjectAndStatus(projectId: string, status?: TaskStatus): Task[] {
    return this.repos.tasks.findAll({ projectId, status })
  }
}
