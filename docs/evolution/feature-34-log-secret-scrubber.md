# Feature 34 — log-secret-scrubber

任务日志入库前识别疑似 secret(API Key / Token / 密码 / 邮箱 / 私钥片段)并脱敏,防止不小心的 secret 混入 logs 被后续索引/分享。

## 用户故事

1. 作为曾经把 `process.env.OPENAI_API_KEY` 值打印到 stdout 的用户,希望 Station 自动把这个值替换成 `***REDACTED:api_key***`,留在 logs 里的是占位不是真 key。
2. 作为要用 F32 分享任务的用户,希望脱敏**默认开启**,避免分享出去的链接里有真 secret。
3. 作为怀疑 Station 把真 secret 存到 DB 的用户,希望有明确的"扫描报告"告诉我"历史 logs 里发现 N 处疑似 secret,已脱敏 / 已跳过",让我决定下一步。

## 核心价值

Secret 泄漏在 LLM 任务里是高频场景 — Claude 经常被要求"读 .env 然后...",stdout 可能回显整段 env。一旦入库,F26 全文搜索 / F32 分享 / F28 报告都会暴露。F34 是"默认安全"哲学在日志层的落地。没这个:secret 泄漏潜在风险常在。

## 交互流程

1. Worker 在把 stdout/stderr 写入 task_logs 前,通过 Scrubber 中间件:
   - 正则匹配常见 pattern:
     - `sk-[a-zA-Z0-9]{20,}`(OpenAI/Anthropic 风格)
     - `gh[ps]_[a-zA-Z0-9]{36}`(GitHub token)
     - `AKIA[A-Z0-9]{16}`(AWS)
     - `-----BEGIN PRIVATE KEY-----`(PEM)
     - 邮件地址(可选,默认关)
   - 替换为 `***REDACTED:<type>:<hash8>***`(hash 让同值可识别但不可还原)
   - 写 `redaction_events` 记审计(不存原值!)
2. Settings 页"安全扫描":
   - 启用/禁用每类规则
   - "扫描历史 logs"按钮(回填脱敏)
   - 扫描报告
3. **失败降级**:
   - 正则编译失败:规则跳过,log 原样入库(带 audit 警告)
   - 性能影响过大(脱敏 > 1MB/s 时):可关闭实时脱敏,仅做历史扫描
4. **反向查询**(审计用):
   - 用户提供 hash 前 8 位,能查到"哪次任务的哪一行有这个 secret",但不能还原原值

## 数据与依赖

- **新表**:`redaction_events(id, task_id, log_id, rule_key, redacted_at, occurrences_count, hash_prefix)`
- **Settings 字段**:`secret_scrubber.rules`, `secret_scrubber.enabled`
- **新 API**:
  - `POST /api/secret-scrubber/scan-history`
  - `GET /api/secret-scrubber/report`
  - `GET /api/secret-scrubber/find?hashPrefix=`
- **复用**:`task_logs`、Worker 写日志路径
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ **脱敏即新的真源** — 原值不存入 Station;对齐"secret 永远不应落 Station 磁盘"原则
- **Unix + 本地优先** ✅ 纯正则,本地
- **默认安全 + 透明操作** ✅ 默认开;每类规则独立开关;reduction_events 透明审计
- **优雅降级** ✅ 正则失败退化为原样入库并 audit 警告
- **Worker Spawn 不动摇** ✅ 在日志写入路径加 middleware,不影响 spawn

## 开放问题

1. **正则漏检** — 自定义格式 secret 无法识别(如公司内部 token)。是否允许用户自定义规则?建议是(`.env` 里定义 `SCRUBBER_CUSTOM_REGEX_1=...`)。
2. **误报** — `sk-test-12345` 可能是真 pattern。是否区分 confidence(纯文本 vs URL 参数)?建议 v1 保守误报,标"疑似"让用户决定。
3. **脱敏是否会影响 Claude 理解** — 如果 prompt 里有 `ANTHROPIC_API_KEY=sk-...`,Claude 看到 `***REDACTED***` 可能困惑。建议**只对 task_logs 脱敏,不对 prompt 脱敏**(prompt 是用户主动输入,信任)。
4. **邮件/数据库 URL 脱敏** — 是否脱敏数据库连接串(`postgresql://user:pass@host`)?敏感度高,建议默认开。
5. **已脱敏数据的可逆性** — 用户声称"我知道我给 Claude 看了什么 key,想取回查"?建议不提供可逆,因为可逆就违背脱敏意义。只支持 hash 定位。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 默认安全的关键环节;出事时极大程度降低损失 |
| 落地难度 | 2 | 正则 + middleware + 报告 UI,工程量小 |
| 风险 | 2 | 误报可能让日志不可读;可关闭和规则配置缓解 |
| 可降级性 | 4 | 关闭规则后新 logs 原样,已脱敏的 logs 不可逆 |
| 自我进化属性 | 2 | 静态规则;可结合 F23 异常检测做"可疑 secret 模式"学习 |
