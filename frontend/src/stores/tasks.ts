import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Task, TaskStatus, TaskUrgency } from '@cc-station/shared-types'
import { api } from '@/api/client'
import { subscribeWs } from '@/composables/useWebSocket'

export interface CreateTaskInput {
  title: string
  prompt: string
  projectId: string
  urgency?: TaskUrgency
}

export const useTasksStore = defineStore('tasks', () => {
  const items = ref<Task[]>([])
  const loaded = ref(false)

  async function load() {
    items.value = await api.get<Task[]>('/tasks')
    loaded.value = true
  }

  const active = computed(() => items.value.filter((t) => !t.deletedAt))

  const byStatus = computed(() => {
    const map: Record<TaskStatus, Task[]> = {
      pending: [],
      running: [],
      done: [],
      failed: [],
      cancelled: [],
    }
    for (const task of active.value) map[task.status].push(task)
    for (const status in map) {
      map[status as TaskStatus].sort((a, b) => {
        const ua = a.urgency === 'urgent' ? 0 : 1
        const ub = b.urgency === 'urgent' ? 0 : 1
        if (ua !== ub) return ua - ub
        return b.createdAt - a.createdAt
      })
    }
    return map
  })

  function byId(id: string) {
    return items.value.find((t) => t.id === id)
  }

  function byProjectId(projectId: string) {
    return active.value.filter((t) => t.projectId === projectId)
  }

  function upsert(task: Task) {
    const idx = items.value.findIndex((t) => t.id === task.id)
    if (idx === -1) items.value = [task, ...items.value]
    else items.value[idx] = task
  }

  async function createTask(input: CreateTaskInput) {
    const task = await api.post<Task>('/tasks', input)
    upsert(task)
    return task
  }

  async function updateStatus(id: string, status: TaskStatus) {
    const task = await api.patch<Task>(`/tasks/${id}/status`, { status })
    upsert(task)
  }

  async function updateTask(id: string, patch: Partial<Task>) {
    const task = await api.patch<Task>(`/tasks/${id}`, patch)
    upsert(task)
  }

  async function removeTask(id: string) {
    const task = await api.del<Task>(`/tasks/${id}`)
    upsert(task)
    return task
  }

  async function restoreTask(id: string) {
    const task = await api.post<Task>(`/tasks/${id}/restore`)
    upsert(task)
  }

  async function rerunTask(id: string, feedback?: string) {
    const task = await api.post<Task>(`/tasks/${id}/rerun`, feedback ? { feedback } : {})
    upsert(task)
    return task
  }

  async function cancelTask(id: string) {
    await updateStatus(id, 'cancelled')
  }

  function counts(): Record<TaskStatus, number> {
    return {
      pending: byStatus.value.pending.length,
      running: byStatus.value.running.length,
      done: byStatus.value.done.length,
      failed: byStatus.value.failed.length,
      cancelled: byStatus.value.cancelled.length,
    }
  }

  // WS 订阅:server 推送的任务更新自动应用到 items
  subscribeWs((event) => {
    if (event.type === 'task:new' || event.type === 'task:updated') {
      upsert(event.payload.task)
    }
  })

  return {
    items,
    loaded,
    active,
    byStatus,
    byId,
    byProjectId,
    load,
    createTask,
    updateStatus,
    updateTask,
    removeTask,
    restoreTask,
    rerunTask,
    cancelTask,
    counts,
  }
})
