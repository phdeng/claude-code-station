import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { AuditLogEntry } from '@cc-station/shared-types'
import { api } from '@/api/client'
import { subscribeWs } from '@/composables/useWebSocket'

export const useAuditStore = defineStore('audit', () => {
  const items = ref<AuditLogEntry[]>([])
  const loaded = ref(false)

  async function load() {
    items.value = await api.get<AuditLogEntry[]>('/system/audit?limit=500')
    loaded.value = true
  }

  const sorted = computed(() => [...items.value].sort((a, b) => b.createdAt - a.createdAt))

  subscribeWs((event) => {
    if (event.type === 'audit:logged') {
      items.value = [event.payload.entry, ...items.value].slice(0, 500)
    }
  })

  return { items, loaded, sorted, load }
})
