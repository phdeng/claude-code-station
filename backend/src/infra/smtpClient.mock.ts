import { nanoid } from 'nanoid'
import { logger } from './logger'
import type { SendMailInput, SendMailResult, SmtpClient } from './smtpClient'

interface Captured extends SendMailInput {
  timestamp: number
  messageId: string
}

const captured: Captured[] = []

export function getCapturedOutbound(): Readonly<Captured>[] {
  return captured.slice()
}

export function clearCapturedOutbound() {
  captured.length = 0
}

export function createMockSmtpClient(): SmtpClient {
  return {
    async send(input) {
      const messageId = `mock-${nanoid(10)}@station.mock`
      const entry: Captured = { ...input, timestamp: Date.now(), messageId }
      captured.push(entry)
      logger.info({ to: input.to, subject: input.subject }, '[mock-smtp] send')
      const result: SendMailResult = { messageId, accepted: true }
      return result
    },
    async verify() {
      return true
    },
    async close() {
      // noop
    },
  }
}
