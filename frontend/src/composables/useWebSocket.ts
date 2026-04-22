import { onMounted, onBeforeUnmount } from 'vue'
import type {
  Task,
  Project,
  Email,
  AuditLogEntry,
  EmailSmtpStatus,
  Settings,
  WechatMessage,
  WechatSendStatus,
  WechatLoginStatus,
} from '@cc-station/shared-types'

export type ServerEvent =
  | { type: 'task:new'; payload: { task: Task } }
  | { type: 'task:updated'; payload: { task: Task } }
  | { type: 'task:started'; payload: { taskId: string; projectId: string } }
  | { type: 'task:log'; payload: { taskId: string; stream: 'stdout' | 'stderr'; chunk: string } }
  | { type: 'task:done'; payload: { taskId: string; exitCode: number; screenshotCount: number } }
  | { type: 'task:failed'; payload: { taskId: string; error: string } }
  | { type: 'email:received'; payload: { email: Email } }
  | { type: 'email:sent'; payload: { emailId: string; status: EmailSmtpStatus } }
  | { type: 'wechat:received'; payload: { message: WechatMessage } }
  | { type: 'wechat:sent'; payload: { messageId: string; status: WechatSendStatus } }
  | {
      type: 'wechat:login'
      payload: {
        status: WechatLoginStatus
        qrUrl?: string
        expiresAt?: number
        userId?: string
        replyQueueLength?: number
      }
    }
  | { type: 'worker:state'; payload: { projectId: string; status: 'idle' | 'busy'; currentTaskId?: string; queueLength: number } }
  | { type: 'project:discovered'; payload: { project: Project } }
  | { type: 'project:missing'; payload: { projectId: string } }
  | { type: 'integration:changed'; payload: { projectId: string; enabled: boolean } }
  | { type: 'settings:changed'; payload: { section: keyof Settings } }
  | { type: 'audit:logged'; payload: { entry: AuditLogEntry } }

type Listener = (event: ServerEvent) => void

let ws: WebSocket | null = null
const listeners = new Set<Listener>()
let reconnectTimer: number | null = null
let reconnectAttempts = 0

function connect() {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  const url = `${proto}://${window.location.host}/ws`
  ws = new WebSocket(url)

  ws.onopen = () => {
    reconnectAttempts = 0
    console.log('[ws] connected')
  }
  ws.onmessage = (ev) => {
    try {
      const event = JSON.parse(ev.data) as ServerEvent
      for (const l of listeners) l(event)
    } catch (err) {
      console.warn('[ws] failed to parse', err)
    }
  }
  ws.onclose = (ev) => {
    console.log('[ws] closed', ev.code)
    ws = null
    if (ev.code !== 4401) {
      // 401 不重连
      scheduleReconnect()
    }
  }
  ws.onerror = (err) => console.warn('[ws] error', err)
}

function scheduleReconnect() {
  if (reconnectTimer !== null) return
  const delay = Math.min(30_000, 1000 * Math.pow(2, reconnectAttempts))
  reconnectAttempts += 1
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null
    connect()
  }, delay)
}

export function useWebSocket(listener?: Listener) {
  onMounted(() => {
    if (!ws) connect()
    if (listener) listeners.add(listener)
  })
  onBeforeUnmount(() => {
    if (listener) listeners.delete(listener)
  })
  return {
    subscribe(l: Listener) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
}

export function subscribeWs(listener: Listener): () => void {
  listeners.add(listener)
  if (!ws) connect()
  return () => listeners.delete(listener)
}
