/**
 * Station 的邮箱账号:Station 登录 SMTP/IMAP 用的"技术账号"。
 * 一般是一个专门开的 Gmail,不是用户平时用的。
 */
export interface StationMailAccount {
  displayName: string
  address: string
  smtpHost: string
  smtpPort: number
  smtpPassword: string
  imapHost: string
  imapPort: number
  imapPassword: string
  pollIntervalSeconds: number
}

/**
 * 目标用户邮箱:Station 发通知的唯一收件人,也是 ALLOWED_SENDER。
 * 所有不来自此地址的入件都会被邮件通道的白名单拒绝。
 */
export interface UserMailAccount {
  displayName: string
  address: string
}

export interface EmailSettings {
  station: StationMailAccount
  user: UserMailAccount
  replyToken: string
}

export interface SecuritySettings {
  dangerousKeywords: string[]
  maxLoginAttempts: number
  sessionLifetimeHours: number
  bindHost: '127.0.0.1' | '0.0.0.0'
}

export interface BehaviorSettings {
  maxConcurrentJobs: number
  taskTimeoutMinutes: number
  debounceSeconds: number
  digestWindowMinutes: number
  projectScanIntervalSeconds: number
}

export interface SystemSettings {
  version: string
  dataDir: string
  autoStart: boolean
}

import type { WechatSettings } from './wechat'

export interface Settings {
  email: EmailSettings
  security: SecuritySettings
  behavior: BehaviorSettings
  system: SystemSettings
  wechat: WechatSettings
}

export type Theme = 'dark' | 'light'
