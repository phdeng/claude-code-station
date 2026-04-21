import { nanoid } from 'nanoid'
import { logger } from './logger'
import type { ImapClient, IncomingMail, IncomingMailHandler } from './imapClient'

/**
 * Mock IMAP:
 * - 内存队列,开发时通过 CLI `dev:inject-email` 或 HTTP 接口塞进来
 * - start() 订阅 handler,任何 inject 都会触发一次
 */
const queue: IncomingMail[] = []
let activeHandler: IncomingMailHandler | null = null

export function injectMockEmail(
  partial: Omit<IncomingMail, 'imapUid' | 'receivedAt'> & { imapUid?: string },
): IncomingMail {
  const mail: IncomingMail = {
    imapUid: partial.imapUid ?? `mock-${nanoid(8)}`,
    from: partial.from,
    to: partial.to,
    subject: partial.subject,
    bodyText: partial.bodyText,
    bodyHtml: partial.bodyHtml,
    receivedAt: Date.now(),
  }
  logger.info({ from: mail.from, subject: mail.subject }, '[mock-imap] inject')
  if (activeHandler) {
    void activeHandler(mail)
  } else {
    queue.push(mail)
  }
  return mail
}

export function createMockImapClient(): ImapClient {
  return {
    async start(handler) {
      activeHandler = handler
      // 回放之前排队的邮件
      while (queue.length) {
        const next = queue.shift()
        if (next) await handler(next)
      }
    },
    async stop() {
      activeHandler = null
    },
    async verify() {
      return true
    },
  }
}
