# Feature 09 — digest-mode

可选"汇总模式"替代"每任务一封邮件",降低通知噪音;紧急任务永远即时发。

## 用户故事

1. 作为每天开 10+ 任务的用户,我不想手机一震一震,只想 18:00 收一封"今日 Station 工作汇总"。
2. 作为在办公时间盯 Station 的用户,我希望办公时间实时通知,下班后汇总模式自动启用。
3. 作为对紧急任务有依赖的用户,我希望紧急任务不走汇总,永远即时发 —— 汇总不能让紧急失效。

## 核心价值

Station 的邮件通知在密集使用场景会变成噪音源,用户要么全关邮件(失去了远程感知),要么全忍(被刷屏到麻木)。本功能给出"噪音/感知"之间的调节旋钮。

## 交互流程

1. `Settings` 新增 `notification_mode` 选项:
   - `immediate`(当前行为)
   - `digest_hourly` / `digest_daily_18`(或自定义 cron)
   - `custom`(按时间段切换:工作时间 immediate,晚间 digest)
2. **非紧急通知**入 `digest_queue` 表,记录 `task_id / event_type / payload / scheduled_send_at`;窗口到期 EmailService 合并生成一封 digest 邮件。
3. **紧急任务** 和 **failed 任务**(可选)仍即时发;failed 的即时性由 Settings 单独控制。
4. **Digest 邮件格式**:
   - 主题 `[Station] 今日工作汇总(N 任务)`
   - 正文按项目分组:`✅ done / ⚠️ failed / ⏩ cancelled` 各分块,每条带 Station URL
   - 附所有任务的截图缩略图(如有)
5. **降级**:
   - 邮件发送失败 → 窗口条目保留,下次 digest 重试
   - 用户临时想"现在就发" → UI 提供"立即 flush"按钮

## 数据与依赖

- **新表**:`digest_queue(id, task_id, event_type, payload JSON, scheduled_send_at, sent_at NULL)`
- **新 API**:`GET /api/digest/pending`、`POST /api/digest/flush`
- **复用**:`EmailService`、`Settings`
- **WS 事件**:无
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 数据来自 `tasks`;digest_queue 只是缓冲区,不是"真理"
- **Unix + 本地优先** ✅ SQLite 队列,无外部依赖
- **默认安全 + 透明操作** ✅ 默认 `immediate`(当前行为);改为 digest 需要用户显式设置;"立即 flush"随时可用
- **优雅降级** ✅ digest 邮件失败不丢数据,紧急通知路径不受影响
- **Worker Spawn 不动摇** ✅ 完全不涉及

## 开放问题

1. 汇总窗口的粒度:hourly / daily / custom cron,该给几档?太灵活会让 Settings UI 复杂。
2. Failed 任务默认即时还是默认汇总?前者安全,后者更干净。
3. 紧急任务定义是否和现有 urgency 字段一致(`urgent / normal / low`)?紧急级是否可在 Settings 自定义。
4. Digest 邮件是否带"解除订阅"链接,还是只在 Settings 里切换?
5. 用户关机 / Station 重启,队列里未发的 digest 怎么处理?补发还是合并到下一窗?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 高频用户对噪音容忍度低,这个功能直接决定"用不用得下去" |
| 落地难度 | 1 | 一个队列表 + 一个 cron / setInterval + 邮件模板 |
| 风险 | 1 | 紧急路径保留 immediate,主要风险只是"汇总邮件样式"做得丑 |
| 可降级性 | 5 | 默认 immediate,切回来零副作用 |
| 自我进化属性 | 2 | 用户体验改善;不直接让 Station 变聪明 |
