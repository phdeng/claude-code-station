import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Email } from '@cc-station/shared-types'
import { api } from '@/api/client'
import { subscribeWs } from '@/composables/useWebSocket'

export const useEmailsStore = defineStore('emails', () => {
  const items = ref<Email[]>([])
  const loaded = ref(false)

  async function load() {
    items.value = await api.get<Email[]>('/emails')
    loaded.value = true
  }

  const sorted = computed(() => [...items.value].sort((a, b) => b.createdAt - a.createdAt))
  const inbound = computed(() => sorted.value.filter((e) => e.direction === 'inbound'))
  const outbound = computed(() => sorted.value.filter((e) => e.direction === 'outbound'))
  const last24h = computed(() => {
    const cutoff = Date.now() - 24 * 3600_000
    return sorted.value.filter((e) => e.createdAt >= cutoff)
  })

  function byId(id: string) {
    return items.value.find((e) => e.id === id)
  }

  function upsert(e: Email) {
    const idx = items.value.findIndex((x) => x.id === e.id)
    if (idx === -1) items.value = [e, ...items.value]
    else items.value[idx] = e
  }

  /**
   * 发送手动邮件 · outbound 强约束:projectId + taskId 必填(前后端双层校验)
   */
  async function send(input: {
    projectId: string
    taskId: string
    subject: string
    bodyText: string
    bodyHtml?: string
  }) {
    const res = await api.post<{ id: string; ok: boolean }>('/emails', input)
    // 等 WS 推送或主动拉取
    const fresh = await api.get<Email>(`/emails/${res.id}`)
    upsert(fresh)
    return fresh
  }

  subscribeWs((event) => {
    if (event.type === 'email:received') upsert(event.payload.email)
    if (event.type === 'email:sent') {
      const existing = byId(event.payload.emailId)
      if (existing) upsert({ ...existing, smtpStatus: event.payload.status, sentAt: Date.now() })
    }
  })

  return { items, loaded, sorted, inbound, outbound, last24h, byId, load, send }
})
