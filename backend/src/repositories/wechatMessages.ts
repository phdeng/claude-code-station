import type { Database } from 'better-sqlite3'
import type { WechatMessage, WechatDirection, WechatSendStatus } from '@cc-station/shared-types'
import { rowToWechatMessage, type WechatMessageRow } from './mappers'

export class WechatMessagesRepo {
  constructor(private db: Database) {}

  findAll(filter: {
    direction?: WechatDirection
    wxUserId?: string
    since?: number
    limit?: number
  } = {}): WechatMessage[] {
    const clauses: string[] = [`deleted_at IS NULL`]
    const params: unknown[] = []
    if (filter.direction) {
      clauses.push(`direction = ?`)
      params.push(filter.direction)
    }
    if (filter.wxUserId) {
      clauses.push(`wx_user_id = ?`)
      params.push(filter.wxUserId)
    }
    if (filter.since) {
      clauses.push(`created_at >= ?`)
      params.push(filter.since)
    }
    const limit = filter.limit ?? 200
    const rows = this.db
      .prepare<unknown[], WechatMessageRow>(
        `SELECT * FROM wechat_messages WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC LIMIT ${limit}`,
      )
      .all(...params)
    return rows.map(rowToWechatMessage)
  }

  findById(id: string): WechatMessage | undefined {
    const row = this.db
      .prepare<[string], WechatMessageRow>(`SELECT * FROM wechat_messages WHERE id = ?`)
      .get(id)
    return row ? rowToWechatMessage(row) : undefined
  }

  findLatestContextToken(wxUserId: string): string | undefined {
    const row = this.db
      .prepare<[string], { context_token: string | null }>(
        `SELECT context_token FROM wechat_messages
         WHERE wx_user_id = ? AND direction = 'inbound' AND context_token IS NOT NULL
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(wxUserId)
    return row?.context_token ?? undefined
  }

  insert(m: WechatMessage): WechatMessage {
    this.db
      .prepare(
        `INSERT INTO wechat_messages (
          id, direction, wx_user_id, type, text, media,
          context_token, quoted_message_id, project_id, task_id,
          send_status, error, classification, created_at, sent_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        m.id,
        m.direction,
        m.wxUserId,
        m.type,
        m.text,
        m.media ? JSON.stringify(m.media) : null,
        m.contextToken ?? null,
        m.quotedMessageId ?? null,
        m.projectId ?? null,
        m.taskId ?? null,
        m.sendStatus ?? null,
        m.error ?? null,
        m.classification ? JSON.stringify(m.classification) : null,
        m.createdAt,
        m.sentAt ?? null,
      )
    return m
  }

  updateSendStatus(id: string, status: WechatSendStatus, error?: string) {
    this.db
      .prepare(`UPDATE wechat_messages SET send_status = ?, error = ?, sent_at = ? WHERE id = ?`)
      .run(status, error ?? null, status === 'sent' ? Date.now() : null, id)
  }

  /** 把 inbound 消息标记为"已回复"(记录是哪条 outbound 回了它) */
  markReplied(inboundId: string, replyMessageId: string) {
    this.db
      .prepare(`UPDATE wechat_messages SET reply_message_id = ? WHERE id = ?`)
      .run(replyMessageId, inboundId)
  }

  /** 分类完成后补填 project_id / classification(不改 reply 状态) */
  updateContext(id: string, projectId: string | undefined, classification?: unknown) {
    this.db
      .prepare(`UPDATE wechat_messages SET project_id = ?, classification = ? WHERE id = ?`)
      .run(projectId ?? null, classification ? JSON.stringify(classification) : null, id)
  }

  /** 扫未回复的 inbound · 给启动时 replay 用 */
  findUnrepliedInbound(sinceMs: number, limit = 100): WechatMessage[] {
    const rows = this.db
      .prepare<[number, number], WechatMessageRow>(
        `SELECT * FROM wechat_messages
         WHERE direction = 'inbound'
           AND reply_message_id IS NULL
           AND deleted_at IS NULL
           AND text NOT LIKE '[REJECTED:%'
           AND created_at >= ?
         ORDER BY created_at ASC
         LIMIT ?`,
      )
      .all(sinceMs, limit)
    return rows.map(rowToWechatMessage)
  }

  countByDirectionSince(direction: WechatDirection, since: number): number {
    const row = this.db
      .prepare<[WechatDirection, number], { n: number }>(
        `SELECT COUNT(*) AS n FROM wechat_messages
         WHERE direction = ? AND created_at >= ? AND deleted_at IS NULL`,
      )
      .get(direction, since)
    return row?.n ?? 0
  }
}
