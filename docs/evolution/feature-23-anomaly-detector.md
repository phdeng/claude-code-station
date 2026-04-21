# Feature 23 — anomaly-detector

检测异常行为信号(非白名单发件人反复重试 / 异常高失败率 / 异常大量任务突增 / 凭据错误频发)并做统一告警,是安全层与运维层之间的观察者。

## 用户故事

1. 作为担心邮箱被滥用的用户,希望"非白名单发件人 1 小时内重试 > 10 次"能触发告警,让我及早发现攻击尝试。
2. 作为监控 Station 自身稳定性的用户,希望"最近 30 分钟任务失败率 > 80%"这种异常指标也有告警。
3. 作为在乎审计完整性的用户,希望所有异常都写到 audit_log 独立事件类型,可以定期批量审阅。

## 核心价值

Station 现有审计层记录所有事件,但没有"谁该看"的机制。用户手动审阅审计日志是不现实的。异常检测相当于审计的"第一道过滤" —— 让真正值得人眼看的事件浮上来。没这个:攻击尝试、凭据错误、突发故障都淹没在日常噪音里。

## 交引流程

1. AnomalyScanner 每 5 分钟跑一次(可配),应用一组规则:
   - **邮件层**:非白名单发件人 1h 内 > N 次;rejected_dangerous_keyword 在 1h 内 > M 次
   - **任务层**:最近 30min 失败率 > 80% 且总任务 > 10;单项目连续失败 > 5
   - **认证层**:5 次密码失败在 1h 内(已有封锁,但升级为告警)
   - **凭据层**:SMTP/IMAP/ANTHROPIC API 调用连续失败 > N 次
2. 触发的异常入 `anomaly_events` 表,同时:
   - 写 audit_log(event = `anomaly:detected`)
   - WS 推通知
   - 复用 EmailService 发邮件(不受 F20 静默影响,因为是安全事件)
3. **前端**:Dashboard 顶部红色横条"检测到 N 个未处理异常",跳转到 `/anomalies` 页
4. **用户操作**:查看 → 标记已处理 / 误报 / 采取行动(如加发件人黑名单)
5. **失败降级**:
   - 规则执行异常 → 单规则跳过,其他规则继续
   - 邮件通道失败 → WS + 本地日志 fallback

## 数据与依赖

- **新表**:`anomaly_events(id, rule_key, severity ENUM[info|warn|critical], detected_at, payload JSON, status ENUM[pending|acknowledged|false_positive|resolved], resolved_at NULL)`
- **新 API**:
  - `GET /api/anomalies?status=pending`
  - `POST /api/anomalies/:id/acknowledge`
  - `POST /api/anomalies/:id/mark-false-positive`
- **复用**:`audit_log`、`emails`、`tasks`、EmailService
- **WS 事件**:`anomaly:detected`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 异常是对原始事件的再索引,不篡改原数据
- **Unix + 本地优先** ✅ 规则引擎 Node 内实现,数据本地
- **默认安全 + 透明操作** ✅ 所有规则透明可查;用户可单独禁用每条规则;false-positive 反馈调节阈值
- **优雅降级** ✅ 单规则失败不影响其他;告警通道故障有 fallback
- **Worker Spawn 不动摇** ✅ 规则只读,不干预任务执行

## 开放问题

1. **规则默认阈值** — 用户环境差异大,默认阈值难普适。是否学习 F15 画像做"个体基线异常"?或引导用户启用两周后 Station 再建议阈值?
2. **误报疲劳** — 规则多了必有误报;是否提供"同规则 24h 内只告警一次"节流?
3. **规则可扩展** — 允许用户自定义规则(SQL 表达式)?复杂度跃升,建议 v1 硬编码,v2 提供 YAML 配置。
4. **严重度分层** — critical 是否应同时触发短信/Telegram?引入新通道违反"本地优先",建议只做邮件。
5. **自愈建议** — 检测到凭据频错,是否自动提示"去 Settings 改密码"?建议做,给 actionable 按钮。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 多数用户日常体感不强;出事时价值极大 |
| 落地难度 | 3 | 规则引擎 + 审计集成 + UI 工作量中等 |
| 风险 | 3 | 误报疲劳导致用户忽略真异常,是典型反模式风险 |
| 可降级性 | 5 | 关闭整个扫描即完全禁用,不影响常规功能 |
| 自我进化属性 | 3 | 规则本身静态,可结合 F15 画像做"动态基线"提升到 4 |
