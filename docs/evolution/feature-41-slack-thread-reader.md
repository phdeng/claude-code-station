# Feature 41 — slack-thread-reader

只读监听特定 Slack 频道或 thread,将新消息作为上下文可选注入任务,或作为任务触发信号。

## 用户故事

1. 作为在 Slack 讨论技术方案、事后要"把讨论结果变成代码"的用户,希望 Station 能读指定 thread,基于讨论内容 + 我的指令自动生成任务。
2. 作为希望被动感知的用户,希望 Station 在 Slack 特定频道出现关键字(如 `#bug`)时提醒我,但不自动创建任务(需我确认)。
3. 作为对 Slack token 谨慎的用户,要求最小权限范围 + 明确展示"Station 将读取什么"。

## 核心价值

技术讨论很多发生在 Slack,但"Slack 讨论 → 代码落地"之间的通路是手动复制粘贴 + 脑内转译。F41 让 Slack 成为 Station 的上下文源,对团队协作场景是"缺失的最后一块拼图"。没这个:Slack 成为孤立知识岛,无法流入 Claude 的上下文。

## 交互流程

1. Settings 配置:
   - Slack Bot Token(User OAuth,channels:history + channels:read 最小)
   - 监听列表:`{ workspace, channel/thread_id, mode: 'passive' | 'trigger', keywords?: [] }`
2. SlackPoller 每 60 秒拉一次(避免 webhook 复杂度):
   - 对每个监听项 `conversations.history`,拿自上次 cursor 后的新消息
   - 落入 `slack_messages` 表(保留 body + user + ts)
3. **两种模式**:
   - **Passive**:仅存储,用户手动创建任务时"附加 Slack 上下文"
   - **Trigger**:匹配关键字 → WS 推 Station UI 提示"Slack 有匹配消息,要不要创建任务?"(**不自动创建**)
4. **消息搜索**:`/slack-messages` 页可查看已抓消息,选中附加到新任务 prompt
5. **失败降级**:
   - Token 失效:停止 polling,UI 大红字提示重配
   - Slack API 超限:指数退避,不崩
   - 网络错:跳过本次,下次继续

## 数据与依赖

- **新表**:
  - `slack_listeners(id, workspace, channel_id, thread_id NULL, mode, keywords JSON, last_cursor, enabled)`
  - `slack_messages(id, listener_id, slack_ts, user, text, attachments JSON, cached_at)`
- **Settings 字段**:`integrations.slack.bot_token`
- **新 API**:
  - `GET/POST/DELETE /api/slack/listeners`
  - `GET /api/slack/messages?listenerId=&since=`
  - `POST /api/tasks/with-slack-context` — 新建任务时带 slack 消息引用
- **复用**:TaskService、prompt 预处理钩子
- **WS 事件**:`slack:message_matched`
- **外部服务**:Slack Web API

## 原则自检

- **对齐真实源** ✅ Slack 是真源;本机 `slack_messages` 只是缓存+搜索索引
- **Unix + 本地优先** ✅ 缓存本机;不做双向同步(永不发消息到 Slack)
- **默认安全 + 透明操作** ✅ 最小 scope;每监听项明示读什么;可暂停/删除
- **优雅降级** ✅ Token 失效不崩;API 错有退避
- **Worker Spawn 不动摇** ✅ 只做上下文注入,不改调度

## 开放问题

1. **为何不用 Slack Webhook/Event Subscriptions** — 需要对外 HTTPS 端点;复杂度高。建议 v1 轮询,v2 配合 F40 webhook-inlet 时评估。
2. **消息中的 @mention / 富文本** — 如何规范化为 Claude 可读文本?建议 block kit → markdown 简单转换。
3. **隐私** — 公司机密频道可能被缓存;建议监听项可设 `auto_delete_after_days`。
4. **多工作区** — Slack Bot Token 通常绑单工作区;多工作区需多 token。建议一个 token 一个 listeners 分组。
5. **主动回复** — 是否允许 Station 在 Slack 发消息(如任务完成通知到 Slack)?明确不做 —— 违反"只读"原则,减少触点和风险。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 重度 Slack 团队价值高;不用 Slack 用户归零 |
| 落地难度 | 3 | Slack API + 轮询 + 缓存 + UI,工程量中等 |
| 风险 | 3 | Token 泄漏 + 私密消息缓存 是主要风险 |
| 可降级性 | 5 | 关闭监听后 Station 完全不动 Slack |
| 自我进化属性 | 2 | 上下文扩展;不是学习型 |
