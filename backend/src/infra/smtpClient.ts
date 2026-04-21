import nodemailer, { type Transporter } from 'nodemailer'
import type { StationMailAccount, UserMailAccount } from '@cc-station/shared-types'

export interface SendMailInput {
  from: string
  to: string
  subject: string
  text: string
  html?: string
}

export interface SendMailResult {
  messageId?: string
  accepted: boolean
  error?: string
}

export interface SmtpClient {
  send(input: SendMailInput): Promise<SendMailResult>
  verify(): Promise<boolean>
  close(): Promise<void>
}

export function createRealSmtpClient(
  station: StationMailAccount,
  password: string,
): SmtpClient {
  let transporter: Transporter | null = null

  function ensure(): Transporter {
    if (!transporter) {
      transporter = nodemailer.createTransport({
        host: station.smtpHost,
        port: station.smtpPort,
        secure: station.smtpPort === 465,
        auth: { user: station.address, pass: password },
      })
    }
    return transporter
  }

  return {
    async send(input) {
      try {
        const result = await ensure().sendMail({
          from: `"${station.displayName}" <${station.address}>`,
          to: input.to,
          subject: input.subject,
          text: input.text,
          html: input.html,
        })
        return { messageId: result.messageId, accepted: true }
      } catch (err) {
        return { accepted: false, error: err instanceof Error ? err.message : String(err) }
      }
    },
    async verify() {
      try {
        await ensure().verify()
        return true
      } catch {
        return false
      }
    },
    async close() {
      transporter?.close()
      transporter = null
    },
  }
}

/** 辅助:构造 To 地址加 displayName 前缀 */
export function formatUserRecipient(user: UserMailAccount): string {
  return user.displayName ? `"${user.displayName}" <${user.address}>` : user.address
}
