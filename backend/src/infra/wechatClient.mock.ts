import { logger } from './logger'
import type {
  WechatClient,
  IncomingWechat,
  IncomingWechatHandler,
  WechatLoginCallbacks,
} from './wechatClient'

/**
 * Mock 微信客户端:
 *   - start() 立即模拟"扫码完成 · 已在线",不触网
 *   - injectIncomingWechat(m) 模拟手机端发消息给 bot
 *   - sendText/sendImage 只记录到 sentLog,不真发
 */
const queue: IncomingWechat[] = []
let activeHandler: IncomingWechatHandler | null = null

export interface MockSent {
  at: number
  userId: string
  kind: 'text' | 'image'
  text?: string
  imageBytes?: number
  caption?: string
}
const sentLog: MockSent[] = []
export function getMockWechatSentLog(): MockSent[] {
  return sentLog.slice()
}
export function clearMockWechatSentLog() {
  sentLog.length = 0
}

export function injectMockIncomingWechat(
  partial: Omit<IncomingWechat, 'timestamp' | 'type'> & { type?: IncomingWechat['type']; timestamp?: number },
): IncomingWechat {
  const m: IncomingWechat = {
    wxUserId: partial.wxUserId,
    type: partial.type ?? 'text',
    text: partial.text,
    contextToken: partial.contextToken,
    quotedMessageId: partial.quotedMessageId,
    timestamp: partial.timestamp ?? Date.now(),
  }
  logger.info({ from: m.wxUserId, type: m.type, text: m.text.slice(0, 80) }, '[mock-wechat] inject')
  if (activeHandler) {
    void activeHandler(m)
  } else {
    queue.push(m)
  }
  return m
}

export function createMockWechatClient(): WechatClient {
  let running = false
  const mockUserId = 'mock-bot@im.wechat'

  return {
    async start(handler, cb: WechatLoginCallbacks) {
      activeHandler = handler
      running = true
      setImmediate(() => {
        try { cb.onOnline(mockUserId) } catch { /* noop */ }
      })
      while (queue.length) {
        const next = queue.shift()
        if (next) await handler(next)
      }
    },
    async stop() {
      activeHandler = null
      running = false
    },
    async sendText(userId, text) {
      sentLog.push({ at: Date.now(), userId, kind: 'text', text })
    },
    async sendImage(userId, data, caption) {
      sentLog.push({ at: Date.now(), userId, kind: 'image', imageBytes: data.byteLength, caption })
    },
    status() {
      return { running, userId: running ? mockUserId : undefined }
    },
  }
}
