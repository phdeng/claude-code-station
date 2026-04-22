-- 004 · 放宽 wechat_messages 的 CHECK 约束
--
-- 背景:migration 002 限制 outbound 必须绑 project+task,但聊天通道下
--       "思考中 / 聊天回复 / 规划预览"都没有 task,会炸约束。
--       SQLite 不支持直接 DROP CONSTRAINT,所以重建表,保留所有列和数据。
-- 注:migrate.ts 已经把每个文件包在 db.transaction 里,这里不能再 BEGIN/COMMIT。

CREATE TABLE wechat_messages_new (
  id                TEXT PRIMARY KEY,
  direction         TEXT NOT NULL,
  wx_user_id        TEXT NOT NULL,
  type              TEXT NOT NULL,
  text              TEXT NOT NULL DEFAULT '',
  media             TEXT,
  context_token     TEXT,
  quoted_message_id TEXT,
  project_id        TEXT,
  task_id           TEXT,
  send_status       TEXT,
  error             TEXT,
  classification    TEXT,
  created_at        INTEGER NOT NULL,
  sent_at           INTEGER,
  deleted_at        INTEGER,
  reply_message_id  TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (task_id) REFERENCES tasks(id)
);

INSERT INTO wechat_messages_new (
  id, direction, wx_user_id, type, text, media,
  context_token, quoted_message_id, project_id, task_id,
  send_status, error, classification, created_at, sent_at,
  deleted_at, reply_message_id
)
SELECT
  id, direction, wx_user_id, type, text, media,
  context_token, quoted_message_id, project_id, task_id,
  send_status, error, classification, created_at, sent_at,
  deleted_at, reply_message_id
FROM wechat_messages;

DROP TABLE wechat_messages;
ALTER TABLE wechat_messages_new RENAME TO wechat_messages;

CREATE INDEX IF NOT EXISTS idx_wechat_dir_created ON wechat_messages(direction, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wechat_user       ON wechat_messages(wx_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wechat_task       ON wechat_messages(task_id);
CREATE INDEX IF NOT EXISTS idx_wechat_reply      ON wechat_messages(reply_message_id)
  WHERE reply_message_id IS NOT NULL;
