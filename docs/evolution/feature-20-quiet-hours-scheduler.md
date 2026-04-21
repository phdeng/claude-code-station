# Feature 20 — quiet-hours-scheduler

定义"静默时段",期间所有非紧急邮件通知延迟到下一个活跃窗发送;与 F09 digest 正交,从时间维度再叠一层节流。

## 用户故事

1. 作为晚上挂 Station 跑任务的用户,我想 22:30 后的邮件不要轰炸我睡觉;到早上 7:00 一起推给我。
2. 作为周末不想被工作邮件打扰的用户,希望把周六整天设为静默。
3. 作为有紧急任务期待的用户,我要求紧急(urgency=urgent)任务**永不静默**,这是我设这个功能的前提。

## 核心价值

F09 digest 按数量节流,F20 按时间节流,两者维度不同。晚上 10:30 完成的任务,digest 可能立刻合并成一封发出来,但用户真正希望的是"全部延到明早"。没这个:digest 不够,用户还是会被夜间邮件惊醒。

## 交互流程

1. Settings 新增 `quiet_hours` 配置:
   - `enabled`, `start_time`, `end_time`, `days_of_week[]`, `timezone` (默认 system)
   - "紧急任务穿透" 开关(默认开)
2. EmailService 发信前检查:
   - 若当前在静默窗 + urgency != urgent → 写入 `scheduled_emails` 表(`send_at = next_active_window_start`)
   - 否则立即发
3. 每 60 秒扫描 `scheduled_emails` 到期条目,调 EmailService 正常发送路径
4. **展示**:
   - Dashboard 顶部横条"静默中,本时段已暂存 N 封邮件",悬停看列表
   - "提前释放"按钮(立即发送所有暂存邮件)
5. **失败降级**:
   - SMTP 故障:暂存邮件留在表中,下次活跃窗重试;失败次数过多降级为"静默结束一次性全发"
   - 时区错乱:fallback 系统时区

## 数据与依赖

- **新表**:`scheduled_emails(id, email_id, send_at, queued_at, released_at NULL, reason TEXT)`
- **Settings 字段**:`quiet_hours`(JSON)
- **新 API**:
  - `GET /api/quiet-hours/pending`
  - `POST /api/quiet-hours/release-now`
- **WS 事件**:`quiet_hours:entered / exited`(前端状态栏刷新)
- **复用**:EmailService、Settings
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 原始邮件记录仍在 emails 表;scheduled_emails 只是延迟队列
- **Unix + 本地优先** ✅ 单进程内 setInterval,无外部调度器
- **默认安全 + 透明操作** ✅ 默认关;紧急穿透兜底;"提前释放"一键可用;audit_log 记录延迟/释放
- **优雅降级** ✅ SMTP 失败不丢邮件;时区错乱有 fallback
- **Worker Spawn 不动摇** ✅ 仅影响邮件发送,与任务执行完全隔离

## 开放问题

1. **紧急穿透的定义** — urgent 级别任务邮件穿透;但"任务失败"是否也视为紧急?建议按 urgency 字段判断,failed 不自动升为 urgent。
2. **活跃窗边界"打折"** — 静默结束瞬间释放 50 封邮件会骚扰。是否在起始 15 分钟内"均匀释放"(每分钟几封)?
3. **多时区场景** — 用户出差时区变了,是否提供"按 IP 自动检测时区"?违反本地优先,建议手动切换。
4. **静默期间 UI 推送** — 静默只管邮件,WS 推给开着的 Station UI 是否照常?建议照常,静默只针对邮件通道。
5. **长静默(比如休假 2 周)处理** — 暂存邮件量可能过大。是否引入上限,超过就聚合?建议 2000 封封顶,超出触发聚合邮件。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 直接解决"夜间骚扰"痛点;与 F09 组合后噪音管理维度完整 |
| 落地难度 | 1 | 一个延迟队列 + setInterval + 时区计算 |
| 风险 | 2 | 紧急穿透逻辑写错会导致真紧急被静默;需要明确测试 |
| 可降级性 | 5 | 关闭开关立即回到即时发送 |
| 自我进化属性 | 2 | 功能本身静态;可结合 F15 画像自动推荐静默时段(进入"随用户演化") |
