import { ImapFlow, type FetchMessageObject } from 'imapflow'
import { simpleParser } from 'mailparser'
import type { StationMailAccount } from '@cc-station/shared-types'
import { logger } from './logger'

export interface IncomingMail {
  imapUid: string
  from: string
  to: string
  subject: string
  bodyText: string
  bodyHtml?: string
  receivedAt: number
}

export type IncomingMailHandler = (mail: IncomingMail) => Promise<void> | void

export interface ImapClient {
  start(handler: IncomingMailHandler): Promise<void>
  stop(): Promise<void>
  verify(): Promise<boolean>
}

const MAX_RECONNECT_DELAY = 30_000
const INITIAL_RECONNECT_DELAY = 1_000
const FALLBACK_POLL_MS = 60_000

/**
 * 真实 IMAP 客户端 · imapflow + mailparser。
 * 策略:
 *   1. 连上 INBOX → 拉一次 UNSEEN → 调 handler(异步串行) → mark Seen
 *   2. 进 IDLE 等 `exists` 事件 → 收到立刻再拉 UNSEEN
 *   3. IDLE 掉线或 error → 指数退避重连
 *   4. 同时有个 60s 兜底 poll,防止 IDLE 错过事件
 */
export function createRealImapClient(
  station: StationMailAccount,
  password: string,
  options: { alreadyProcessedUids?: Set<string> } = {},
): ImapClient {
  let client: ImapFlow | null = null
  let stopped = false
  let handlerRef: IncomingMailHandler | null = null
  let reconnectTimer: NodeJS.Timeout | null = null
  let fallbackTimer: NodeJS.Timeout | null = null
  let reconnectAttempt = 0
  let fetching = false

  // 本地已处理 UID 集合 —— 163 等服务器有时不认 \Seen flag 更新,导致重连时同一封邮件被反复拉。
  // 用 Set 做第二道兜底:只要 handler 成功返回,UID 就不再处理。
  const processedUids = new Set<string>(options.alreadyProcessedUids ?? [])

  async function fetchUnseen() {
    if (!client || !client.usable || stopped || !handlerRef) return
    if (fetching) return
    fetching = true
    try {
      const lock = await client.getMailboxLock('INBOX')
      try {
        const uids = await client.search({ seen: false }, { uid: true })
        if (!uids || uids.length === 0) return
        // 过滤掉本地已处理过的 UID(服务器 Seen 失效的兜底)
        const fresh = uids.filter((uid) => !processedUids.has(String(uid)))
        if (fresh.length === 0) {
          // 所有"未读" UID 其实本地都处理过 → 批量补打 Seen,让 163 下次 search 不再返
          await bestEffortMarkSeen(uids)
          return
        }
        for await (const msg of client.fetch(
          fresh,
          { uid: true, source: true, internalDate: true },
          { uid: true },
        )) {
          await processMessage(msg)
        }
      } finally {
        lock.release()
      }
    } catch (err) {
      logger.error({ err: String(err) }, 'imap · fetch cycle failed')
    } finally {
      fetching = false
    }
  }

  async function bestEffortMarkSeen(uids: number[]) {
    if (!client) return
    try {
      // 传 array + uid:true · 多种 API 形式之一;失败不影响后续
      await client.messageFlagsAdd(uids, ['\\Seen'], { uid: true })
    } catch (err) {
      logger.debug({ err: String(err), uids }, 'imap · mark seen failed (best-effort)')
    }
  }

  async function processMessage(msg: FetchMessageObject) {
    if (!client || !msg.source || !msg.uid || !handlerRef) return
    const uidStr = String(msg.uid)
    try {
      const parsed = await simpleParser(msg.source)
      const mail: IncomingMail = {
        imapUid: uidStr,
        from: firstAddress(parsed.from?.value) ?? '',
        to: firstAddress(parsed.to && 'value' in parsed.to ? parsed.to.value : undefined) ?? station.address,
        subject: parsed.subject ?? '(无主题)',
        bodyText: parsed.text ?? '',
        bodyHtml: typeof parsed.html === 'string' ? parsed.html : undefined,
        receivedAt: toMillis(msg.internalDate ?? parsed.date),
      }
      logger.info(
        { uid: msg.uid, from: mail.from, subject: mail.subject },
        'imap · received',
      )
      await handlerRef(mail)
      // 本地记已处理 —— 服务器 Seen 不可靠时的主要防重复机制
      processedUids.add(uidStr)
      // best-effort 还是试一把 Seen
      await bestEffortMarkSeen([msg.uid])
    } catch (err) {
      logger.error({ err: String(err), uid: msg.uid }, 'imap · process message failed')
    }
  }

  async function connectLoop() {
    if (stopped) return
    try {
      logger.info(
        { host: station.imapHost, port: station.imapPort, user: station.address },
        'imap · connecting',
      )
      client = new ImapFlow({
        host: station.imapHost,
        port: station.imapPort,
        secure: station.imapPort === 993,
        auth: { user: station.address, pass: password },
        logger: false,
        emitLogs: false,
      })
      client.on('error', (err) => logger.warn({ err: String(err) }, 'imap · client error'))
      client.on('close', () => {
        logger.info('imap · connection closed')
        if (!stopped) scheduleReconnect()
      })
      client.on('exists', () => {
        // 新邮件通知,立刻再拉一次
        void fetchUnseen()
      })

      await client.connect()
      await client.mailboxOpen('INBOX')
      logger.info('imap · connected + mailbox opened')
      reconnectAttempt = 0

      // 首次连接先把存量 UNSEEN 消化一遍
      await fetchUnseen()

      // 进 IDLE(底层会保持连接,`exists` 事件由 on handler 接)
      // imapflow 的 idle 是 long-polling,不返回直到 timeout 或收到 new message
      while (!stopped && client.usable) {
        try {
          await client.idle()
          // idle 正常返回(通常是 timeout 或 server 主动断 IDLE)→ 再拉一次
          await fetchUnseen()
        } catch (err) {
          logger.warn({ err: String(err) }, 'imap · idle error')
          break
        }
      }
    } catch (err) {
      logger.error({ err: String(err) }, 'imap · connect or idle crashed')
    }
    if (!stopped) scheduleReconnect()
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer) return
    const delay = Math.min(
      MAX_RECONNECT_DELAY,
      INITIAL_RECONNECT_DELAY * Math.pow(2, reconnectAttempt),
    )
    reconnectAttempt += 1
    logger.info({ delay, attempt: reconnectAttempt }, 'imap · reconnect scheduled')
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      void connectLoop()
    }, delay)
  }

  function startFallbackPoll() {
    if (fallbackTimer) return
    fallbackTimer = setInterval(() => {
      void fetchUnseen()
    }, FALLBACK_POLL_MS)
  }

  return {
    async start(handler) {
      stopped = false
      handlerRef = handler
      startFallbackPoll()
      void connectLoop()
    },
    async stop() {
      stopped = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (fallbackTimer) clearInterval(fallbackTimer)
      reconnectTimer = null
      fallbackTimer = null
      if (client) {
        try {
          await client.logout()
        } catch {
          /* already dead */
        }
        client = null
      }
    },
    async verify() {
      // 握手测试 · 临时连一次看看
      const test = new ImapFlow({
        host: station.imapHost,
        port: station.imapPort,
        secure: station.imapPort === 993,
        auth: { user: station.address, pass: password },
        logger: false,
      })
      try {
        await test.connect()
        await test.logout()
        return true
      } catch (err) {
        logger.warn({ err: String(err) }, 'imap · verify failed')
        return false
      }
    },
  }
}

function firstAddress(addresses?: Array<{ address?: string }>): string | undefined {
  return addresses?.[0]?.address
}

function toMillis(d: Date | string | null | undefined): number {
  if (!d) return Date.now()
  if (d instanceof Date) return d.getTime()
  const parsed = new Date(d).getTime()
  return Number.isFinite(parsed) ? parsed : Date.now()
}
