import type { EmailClassification } from './email'

export type WechatDirection = 'inbound' | 'outbound'
export type WechatMessageType = 'text' | 'image' | 'voice' | 'file' | 'video'
export type WechatSendStatus = 'queued' | 'sent' | 'failed' | 'skipped_offline'
export type WechatLoginStatus = 'logged_out' | 'awaiting_scan' | 'online' | 'offline' | 'error'

export interface WechatMediaRef {
  kind: 'image' | 'voice' | 'file' | 'video'
  localPath: string
  origName?: string
  sizeBytes?: number
  transcript?: string
}

export interface WechatMessage {
  id: string
  direction: WechatDirection
  wxUserId: string
  type: WechatMessageType
  text: string
  media?: WechatMediaRef[]
  contextToken?: string
  quotedMessageId?: string
  projectId?: string
  taskId?: string
  sendStatus?: WechatSendStatus
  error?: string
  classification?: EmailClassification
  createdAt: number
  sentAt?: number
  deletedAt?: number
  /** inbound 专用 · 指向回复给它的 outbound 消息 id;有值即"已回复" */
  replyMessageId?: string
}

export interface StationWxAccount {
  botNickname: string
  storageDir: string
  logLevel: 'debug' | 'info' | 'warn' | 'error' | 'silent'
}

export interface UserWxAccount {
  displayName: string
  wxUserId: string
}

export interface WechatSettings {
  enabled: boolean
  station: StationWxAccount
  user: UserWxAccount
  allowedWxIds: string[]
  loginStatus: WechatLoginStatus
  lastOnlineAt?: number
  loggedInUserId?: string
}
