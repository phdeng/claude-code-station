import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Project } from '@cc-station/shared-types'
import { api } from '@/api/client'
import { subscribeWs } from '@/composables/useWebSocket'

export const useProjectsStore = defineStore('projects', () => {
  const items = ref<Project[]>([])
  const loaded = ref(false)

  async function load() {
    items.value = await api.get<Project[]>('/projects')
    loaded.value = true
  }

  const active = computed(() => items.value.filter((p) => p.status === 'active'))

  function byId(id: string) {
    return items.value.find((p) => p.id === id)
  }
  function byPath(path: string) {
    return items.value.find((p) => p.path === path)
  }

  function upsert(p: Project) {
    const idx = items.value.findIndex((x) => x.id === p.id)
    if (idx === -1) items.value = [p, ...items.value]
    else items.value[idx] = p
  }

  async function updateProject(id: string, patch: Partial<Project>) {
    const p = await api.patch<Project>(`/projects/${id}`, patch)
    upsert(p)
  }

  async function toggleIntegration(id: string) {
    const current = byId(id)
    if (!current) return
    const url = current.integrationEnabled
      ? `/projects/${id}/integration/disable`
      : `/projects/${id}/integration/enable`
    const p = await api.post<Project>(url)
    upsert(p)
  }

  async function toggleWorker(id: string) {
    const current = byId(id)
    if (!current) return
    await updateProject(id, { workerEnabled: !current.workerEnabled })
  }

  async function rescan() {
    await api.post('/projects/rescan')
    await load()
  }

  subscribeWs((event) => {
    if (event.type === 'project:discovered') upsert(event.payload.project)
    if (event.type === 'project:missing') {
      const p = byId(event.payload.projectId)
      if (p) upsert({ ...p, status: 'missing' })
    }
    if (event.type === 'integration:changed') {
      const p = byId(event.payload.projectId)
      if (p) upsert({ ...p, integrationEnabled: event.payload.enabled })
    }
  })

  return {
    items,
    loaded,
    active,
    load,
    byId,
    byPath,
    updateProject,
    toggleIntegration,
    toggleWorker,
    rescan,
  }
})
