# Feature 40 — webhook-inlet

通用 Webhook 入口,允许第三方(GitHub / Linear / 自定义脚本)通过 HTTP POST 触发任务创建或上下文注入。

## 用户故事

1. 作为要让 GitHub Action 跑完后自动触发 Station 任务的用户,希望 GH 能 POST 到 `http://my-tunnel.ts.net/api/webhook/gh-action-done`,Station 据此创建"基于 CI 结果分析"任务。
2. 作为自定义脚本用户,希望写个 cron 脚本 POST "每天早上推送热门 issue 列表",Station 据此创建"今日计划"任务。
3. 作为担心安全的用户,希望每个 webhook 有独立 token + 签名 + 可吊销。

## 核心价值

当前 Station 外部触发唯一通道是邮件(IMAP 轮询)。邮件延迟高、调试复杂。Webhook 是更直接的"第三方→Station"通道,打开自动化可能性。没这个:与其他开发工具集成全靠邮件"绕一圈",用户自定义自动化成本高。

## 交互流程

1. Settings 新页"Webhooks",用户可创建多个 webhook:
   - 名称 / 目的描述
   - 触发动作:`create_task` / `inject_context` / `custom_handler`(脚本)
   - 签发 token(一次性显示,之后只存 hash)
   - 可选:签名密钥(HMAC-SHA256 验证 body)
   - 白名单 IP(可选)
2. 外部调用:
   ```
   POST /api/webhooks/<slug>
   X-Station-Webhook-Token: <token>
   X-Station-Signature: sha256=<hmac>
   Body: {...}
   ```
3. WebhookHandler:
   - 验证 token / 签名 / IP 白名单
   - 根据 action 类型调用对应 service(TaskService.create / 注入 context 等)
   - 返回执行结果或 task_id
4. **展示**:Webhook 管理页列出所有 webhook + 最近 10 次调用记录(时间 / 来源 IP / 状态 / 耗时)
5. **失败降级**:
   - Token 无效 / 签名错:返回 401 + audit log
   - Handler 错误:返回 500,但不影响其他 webhook

## 数据与依赖

- **新表**:
  - `webhooks(id, slug, name, action_type, token_hash, signature_secret_hash NULL, ip_whitelist JSON, enabled, created_at)`
  - `webhook_calls(id, webhook_id, received_at, source_ip, body_size, status, result_summary, duration_ms)`
- **新 API**:
  - `POST /api/webhooks/:slug` — 公开入口(无 session)
  - CRUD `/api/admin/webhooks` — 管理(有 session)
- **复用**:TaskService、F12 external context 逻辑
- **WS 事件**:`webhook:received`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ Webhook 只是触发,最终数据走现有 task / context 路径
- **Unix + 本地优先** ✅ 单进程内路由;无中间 queue
- **默认安全 + 透明操作** ✅ 每 webhook 独立 token + 可选签名 + IP 白名单 + 可吊销 + audit log 完整
- **优雅降级** ✅ 无效请求立即 401 不影响主流程
- **Worker Spawn 不动摇** ✅ Webhook 创建任务走正常队列,不特殊

## 开放问题

1. **STATION_BIND=127.0.0.1** — Webhook 对外必须 0.0.0.0 或 Tailscale;与 F30 / F32 相同的网络暴露问题。建议统一文档。
2. **Custom handler 脚本** — 允许用户写 JS 处理?复杂+危险。建议 v1 只开 `create_task` / `inject_context` 两种预设,v2 再评估脚本沙箱。
3. **重放攻击** — 仅签名不够,需 timestamp nonce。建议签名 payload 包含 timestamp,过期拒绝。
4. **速率限制** — 同 webhook 每秒最多 N 次,防被刷。建议默认 10 QPS,可配。
5. **批量任务创建** — 一个 POST 创建多任务?建议允许(body 为 array),但需标清楚总数上限。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 自动化重度用户刚需;轻用户永不碰 |
| 落地难度 | 3 | 路由 + 签名 + 限流 + 管理 UI,工程量中等 |
| 风险 | 3 | 对外端点,安全最关键;token+签名+IP 白名单+audit 多层兜底 |
| 可降级性 | 5 | 关闭所有 webhook 后不影响任何现有功能 |
| 自我进化属性 | 2 | 扩展通道;不是学习型 |
