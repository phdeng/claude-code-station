-- cc-station · Schema v2 · 微信通道
-- 和 emails 表两路并行,共用 projects / tasks 下游

-- ─── 微信消息表 ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wechat_messages (
  id                TEXT PRIMARY KEY,
  direction         TEXT NOT NULL,           -- 'inbound' | 'outbound'
  wx_user_id        TEXT NOT NULL,           -- xxx@im.wechat
  type              TEXT NOT NULL,           -- text | image | voice | file | video
  text              TEXT NOT NULL DEFAULT '',
  media             TEXT,                    -- JSON WechatMediaRef[]
  context_token     TEXT,                    -- 回复上下文必回传
  quoted_message_id TEXT,
  project_id        TEXT,
  task_id           TEXT,
  send_status       TEXT,                    -- outbound: queued | sent | failed | skipped_offline
  error             TEXT,
  classification    TEXT,                    -- JSON · 复用 EmailClassification
  created_at        INTEGER NOT NULL,
  sent_at           INTEGER,
  deleted_at        INTEGER,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (task_id) REFERENCES tasks(id),
  CHECK (
    direction = 'inbound'
    OR (project_id IS NOT NULL AND task_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_wechat_dir_created ON wechat_messages(direction, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wechat_user       ON wechat_messages(wx_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wechat_task       ON wechat_messages(task_id);

-- ─── tasks 表扩字段(MVP 只私聊,先给 wechat 链路留位) ──────────────
ALTER TABLE tasks ADD COLUMN source_wechat_message_id TEXT;
ALTER TABLE tasks ADD COLUMN notify_channel TEXT;         -- NULL = 按 source 自动推断
