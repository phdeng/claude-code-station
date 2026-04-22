import type { StationWxAccount, WechatMessageType } from '@cc-station/shared-types'
import { logger } from './logger'

// SDK 类型同步:避免动态 import 时 TS 推不出来
type WeChatBotType = import('@cc-station/wechat-sdk').WeChatBot
type IncomingMessageSdk = import('@cc-station/wechat-sdk').IncomingMessage

export interface IncomingWechat {
  wxUserId: string
  type: WechatMessageType
  text: string
  contextToken?: string
  quotedMessageId?: string
  timestamp: number
}

export type IncomingWechatHandler = (m: IncomingWechat) => Promise<void> | void

export interface WechatLoginCallbacks {
  onQr: (qrUrl: string, expiresAt: number) => void
  onScanned: () => void
  onOnline: (userId: string) => void
  onExpired: () => void
  onError: (err: unknown) => void
}

export interface WechatStatus {
  running: boolean
  userId?: string
  lastError?: string
}

export interface WechatClient {
  start(handler: IncomingWechatHandler, callbacks: WechatLoginCallbacks): Promise<void>
  stop(): Promise<void>
  sendText(userId: string, text: string): Promise<void>
  sendImage(userId: string, data: Buffer, caption?: string): Promise<void>
  status(): WechatStatus
}

/**
 * 真实微信客户端 · 封装 @cc-station/wechat-sdk
 * 登录后长轮询,收到消息适配为 IncomingWechat 调 handler。
 * 任何抛错都经 callbacks.onError 报告,不会冒泡到调用方。
 */
export function createRealWechatClient(station: StationWxAccount): WechatClient {
  let bot: WeChatBotType | null = null
  let runPromise: Promise<void> | null = null
  let running = false
  let userId: string | undefined
  let lastError: string | undefined

  return {
    async start(handler, cb) {
      const { WeChatBot } = await import('@cc-station/wechat-sdk')

      bot = new WeChatBot({
        storage: 'file',
        storageDir: station.storageDir,
        logLevel: station.logLevel,
      })

      bot.on('error', (err: unknown) => {
        lastError = err instanceof Error ? err.message : String(err)
        try { cb.onError(err) } catch (e) { logger.warn({ e }, 'onError cb threw') }
      })
      bot.on('session:expired', () => {
        try { cb.onExpired() } catch (e) { logger.warn({ e }, 'onExpired cb threw') }
      })

      const creds = await bot.login({
        callbacks: {
          onQrUrl: (url: string) => {
            try { cb.onQr(url, Date.now() + 180_000) } catch (e) { logger.warn({ e }, 'onQr cb threw') }
          },
          onScanned: () => {
            try { cb.onScanned() } catch (e) { logger.warn({ e }, 'onScanned cb threw') }
          },
          onExpired: () => {
            try { cb.onExpired() } catch (e) { logger.warn({ e }, 'onExpired cb threw') }
          },
        },
      })
      userId = creds.userId
      try { cb.onOnline(creds.userId) } catch (e) { logger.warn({ e }, 'onOnline cb threw') }

      bot.onMessage(async (msg: IncomingMessageSdk) => {
        try {
          await handler({
            wxUserId: msg.userId,
            type: msg.type,
            text: msg.text,
            contextToken: msg._contextToken,
            quotedMessageId: undefined,
            timestamp: msg.timestamp instanceof Date ? msg.timestamp.getTime() : Date.now(),
          })
        } catch (err) {
          logger.error({ err, wxUserId: msg.userId }, 'wechat handler threw')
        }
      })

      running = true
      runPromise = bot.start()
    },
    async stop() {
      running = false
      try {
        bot?.stop()
      } catch {
        /* already stopped */
      }
      bot = null
      if (runPromise) {
        await runPromise.catch(() => {})
        runPromise = null
      }
    },
    async sendText(uid, text) {
      if (!bot) throw new Error('wechat client not started')
      await bot.send(uid, text)
    },
    async sendImage(uid, data, caption) {
      if (!bot) throw new Error('wechat client not started')
      await bot.send(uid, caption ? { image: data, caption } : { image: data })
    },
    status() {
      return { running, userId, lastError }
    },
  }
}
