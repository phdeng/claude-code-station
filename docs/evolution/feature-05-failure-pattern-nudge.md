# Feature 05 — failure-pattern-nudge

同一项目同类任务连续失败时,自动用 Haiku 摘要错误共性并邮件推送(合并通知,不每次发)。

## 用户故事

1. 作为用户,某个项目连续 3 次 build 任务都 failed,我希望收到一封邮件:"这 3 次都是 `ENOSPC: no space left`,建议清磁盘";而不是分别收到 3 封失败通知。
2. 作为用户,我不想被刷屏 —— 同一类错误 24 小时内只提醒一次,之后继续失败也只追加一行"仍在发生"。
3. 作为用户,邮件里要能看到每次失败的 task_id 链接回 Station UI,方便快速跳进去打回重做。

## 核心价值

现在的失败通知是"每任务一封",用户看到第三封的时候通常已经不耐烦而漏掉了原因共性。本功能把"失败"从事件变成"模式",鼓励根治而不是一次次重试。没这个:用户重复交同样错误的任务直到某天手动发现规律。

## 交互流程

1. TaskService 在任务落 failed 时,触发 `failure_pattern_check`:
   - 查同项目、相同 `task_type`、最近 N 小时(默认 6)内的 failed 任务
   - 若数量 ≥ 阈值(默认 3) **且** 最近一次 nudge 在 24 小时前 → 进入 nudge 路径
2. **生成摘要**:
   - 取每次失败的 stderr 末尾 500 字符 + task prompt
   - Haiku 固定 schema 输出:`{common_cause, evidence_task_ids, suggested_next_step, confidence}`
   - confidence < 0.5 → 不发,避免噪音
3. **邮件**:
   - 主题 `[Station] <project> 连续失败摘要`
   - 正文含共性原因、建议下一步、每个 failed task 的 Station URL
   - 底部"打回所有"链接 = 生成一个预填 prompt 的新任务草稿
4. **降级**:Haiku 不可达 → 退化为"纯计数通知"(只说连续失败次数和 task_id 列表,不摘要)。
5. **冷却**:24 小时内同项目同 `task_type` 最多一封 nudge 邮件。

## 数据与依赖

- **新表**:`failure_nudges(id, project_id, task_type, created_at, task_ids JSON, summary TEXT, confidence REAL)`
- **新 API**:`GET /api/failure-nudges`、`POST /api/failure-nudges/:id/dismiss`
- **复用**:`tasks`、`task_logs`、`EmailService`
- **WS 事件**:`failure_nudge:new`
- **外部服务**:Claude Haiku(可选,降级可关)

## 原则自检

- **对齐真实源** ✅ 只读 `tasks`,不改任务状态
- **Unix + 本地优先** ✅ 新表 + 复用 EmailService;无新进程
- **默认安全 + 透明操作** ✅ 所有 nudge 入 `failure_nudges` 表可审计;可关;冷却期强制避免骚扰
- **优雅降级** ✅ 无 LLM 退为纯计数通知;失败不影响 failed 任务的常规通知链路
- **Worker Spawn 不动摇** ✅ 纯事件驱动,不涉及 Worker

## 开放问题

1. 阈值(3 次 / 6 小时窗口)是否太激进?是否按项目单独配置?
2. nudge 邮件和每任务 failed 通知**同时发还是互斥**?前者信息完整但冗余,后者需要用户信任 nudge 的完整性。
3. "打回所有"链接是否要自动把建议下一步拼进新 prompt,还是只留空模板?
4. `task_type` 分组粒度(build / test / debug / ...)谁来定?是否复用 LLM 分类器已有的 task_type?
5. 如果 confidence 高但用户明确 dismiss,下次相同模式是否不再 nudge?需要"已忽略模式"列表。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 把被动失败通知升级为主动诊断,用户几天内就能命中一次 |
| 落地难度 | 2 | 触发逻辑简单;主要工作在 Haiku prompt 设计和冷却策略 |
| 风险 | 2 | 误报 / 刷屏是主要风险;靠 confidence 阈值 + 冷却 + dismiss 列表兜底 |
| 可降级性 | 5 | Settings 一开关完全关闭,不影响常规通知链路 |
| 自我进化属性 | 3 | 从单点失败变成"模式识别",是主动协助的雏形 |
