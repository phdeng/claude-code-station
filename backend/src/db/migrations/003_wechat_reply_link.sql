-- wechat_messages 添加 reply_message_id:inbound → 指向最终回复的 outbound id
ALTER TABLE wechat_messages ADD COLUMN reply_message_id TEXT;
CREATE INDEX IF NOT EXISTS idx_wechat_reply ON wechat_messages(reply_message_id) WHERE reply_message_id IS NOT NULL;
