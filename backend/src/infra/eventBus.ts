import { EventEmitter } from 'node:events'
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

/**
 * 后端内部事件总线;WebSocket 层订阅后推给前端。
 * 事件 payload 与前端 ServerEvent 联合类型一一对应。
 */
export interface BackendEvents {
  'task:new': { task: Task }
  'task:updated': { task: Task }
  'task:started': { taskId: string; projectId: string }
  'task:log': { taskId: string; stream: 'stdout' | 'stderr'; chunk: string }
  'task:done': { taskId: string; exitCode: number; screenshotCount: number }
  'task:failed': { taskId: string; error: string }
  'email:received': { email: Email }
  'email:sent': { emailId: string; status: EmailSmtpStatus }
  'wechat:received': { message: WechatMessage }
  'wechat:sent': { messageId: string; status: WechatSendStatus }
  'wechat:login': {
    status: WechatLoginStatus
    qrUrl?: string
    expiresAt?: number
    userId?: string
    /** 回复池当前长度(可选 · 仅 queue 变化时携带) */
    replyQueueLength?: number
  }
  'worker:state': {
    projectId: string
    status: 'idle' | 'busy'
    currentTaskId?: string
    queueLength: number
  }
  'project:discovered': { project: Project }
  'project:missing': { projectId: string }
  'integration:changed': { projectId: string; enabled: boolean }
  'settings:changed': { section: keyof Settings }
  'audit:logged': { entry: AuditLogEntry }
}

type EventName = keyof BackendEvents

class TypedEventBus extends EventEmitter {
  emitTyped<E extends EventName>(event: E, payload: BackendEvents[E]): void {
    this.emit(event, payload)
    // 通配订阅者("*")可以拿到所有事件(用于 WS 广播)
    this.emit('*', { type: event, payload })
  }

  onTyped<E extends EventName>(event: E, listener: (payload: BackendEvents[E]) => void): this {
    return this.on(event, listener)
  }

  onAny(listener: (msg: { type: EventName; payload: BackendEvents[EventName] }) => void): this {
    return this.on('*', listener)
  }
}

export const eventBus = new TypedEventBus()
eventBus.setMaxListeners(50)

export type { TypedEventBus, EventName }
