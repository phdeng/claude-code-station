import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { WechatMessage, WechatLoginStatus } from '@cc-station/shared-types'
import { api } from '@/api/client'
import { subscribeWs } from '@/composables/useWebSocket'

export interface WechatStatusSnapshot {
  status: WechatLoginStatus
  loggedInUserId?: string
  lastOnlineAt?: number
  lastError?: string
  isMocked: boolean
  qr?: { url: string; expiresAt: number }
  replyQueueLength?: number
}

export const useWechatStore = defineStore('wechat', () => {
  const items = ref<WechatMessage[]>([])
  const loaded = ref(false)
  const status = ref<WechatStatusSnapshot>({ status: 'logged_out', isMocked: false, replyQueueLength: 0 })

  async function load() {
    items.value = await api.get<WechatMessage[]>('/wechat/messages')
    loaded.value = true
  }

  async function loadStatus() {
    status.value = await api.get<WechatStatusSnapshot>('/wechat/status')
  }

  async function reconnect() {
    await api.post('/wechat/reconnect')
    await loadStatus()
  }

  async function disconnect() {
    await api.post('/wechat/disconnect')
    await loadStatus()
  }

  const sorted = computed(() => [...items.value].sort((a, b) => b.createdAt - a.createdAt))
  const inbound = computed(() => sorted.value.filter((m) => m.direction === 'inbound'))
  const outbound = computed(() => sorted.value.filter((m) => m.direction === 'outbound'))
  const last24h = computed(() => {
    const cutoff = Date.now() - 24 * 3600_000
    return sorted.value.filter((m) => m.createdAt >= cutoff)
  })

  function byId(id: string) {
    return items.value.find((m) => m.id === id)
  }

  function upsert(m: WechatMessage) {
    const idx = items.value.findIndex((x) => x.id === m.id)
    if (idx === -1) items.value = [m, ...items.value]
    else items.value[idx] = m
  }

  async function send(input: { projectId: string; taskId: string; wxUserId: string; text: string }) {
    const res = await api.post<{ id: string; ok: boolean }>('/wechat/send', input)
    const fresh = await api.get<WechatMessage>(`/wechat/messages/${res.id}`)
    upsert(fresh)
    return fresh
  }

  /** 开发/测试注入 · 仅 mock 通道下会成功 */
  async function injectIncoming(input: { wxUserId: string; text: string }) {
    await api.post('/wechat/dev/inject-incoming', input)
  }

  subscribeWs((event) => {
    if (event.type === 'wechat:received') {
      upsert(event.payload.message)
    } else if (event.type === 'wechat:sent') {
      const existing = byId(event.payload.messageId)
      if (existing) upsert({ ...existing, sendStatus: event.payload.status, sentAt: Date.now() })
    } else if (event.type === 'wechat:login') {
      const { status: s, qrUrl, expiresAt, userId, replyQueueLength } = event.payload
      status.value = {
        ...status.value,
        status: s,
        loggedInUserId: userId ?? status.value.loggedInUserId,
        qr: qrUrl && expiresAt ? { url: qrUrl, expiresAt } : undefined,
        replyQueueLength:
          typeof replyQueueLength === 'number' ? replyQueueLength : status.value.replyQueueLength,
      }
      if (s === 'online') status.value.lastOnlineAt = Date.now()
    }
  })

  return {
    items,
    loaded,
    status,
    sorted,
    inbound,
    outbound,
    last24h,
    byId,
    load,
    loadStatus,
    reconnect,
    disconnect,
    send,
    injectIncoming,
  }
})
