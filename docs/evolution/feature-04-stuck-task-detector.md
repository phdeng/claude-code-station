# Feature 04 — stuck-task-detector

任务长时间无 stdout / `[PROGRESS]` 输出时主动推断原因并提醒用户。

## 用户故事

1. 作为用户,我提交一个任务后去开会,回来发现它卡在 permission prompt 2 小时了;我希望 Station 10 分钟内就告诉我"疑似卡 permission"。
2. 作为在 UI 看任务列表的用户,我希望"疑似卡住"的任务能有一个醒目徽标,而不是全部都显示 running。
3. 作为邮件用户,我希望可选配置"卡住超过 N 分钟发邮件通知",但默认不开 —— 不要把通知做成骚扰。

## 核心价值

Worker Spawn 模型下,子进程可能在几种隐性状态里僵住:等 permission / 等 MCP 回应 / 死循环思考 / CLI 本身 hang。用户当前只能自己盯着。没这个功能:长期看会有一批任务默默耗槽位,用户以为 Station 在跑其实已经无效工作很久了。

## 交互流程

1. `tasks` 表加字段 `last_output_at`(Worker 每收到 stdout 行就刷新)。
2. Worker 空闲轮询(5 秒)顺便扫自己 running 的任务:若 `now() - last_output_at > threshold`(默认 5 分钟),转入"疑似卡住"状态。
3. **推断原因**:读最后 20 行 stdout/stderr,用纯正则匹配:
   - 含 `Do you want to allow|permission prompt` → "卡 permission"
   - 含 `waiting for tool|mcp` → "等 MCP 响应"
   - 无任何输出 → "无输出,可能 hang"
   - 其它 → "无法推断"
4. **呈现**:
   - UI 任务卡片加"疑似卡住"徽标 + tooltip 显示推断原因。
   - WS 推 `task:stuck_suspected` 事件。
   - 邮件通知:默认关;开启后每个任务只发一次,同时告诉用户"若是误报请在 Settings 调长阈值"。
5. **不自动介入** —— 只提醒,不 SIGTERM、不重启、不 cancel。

## 数据与依赖

- **新字段**:`tasks.last_output_at TIMESTAMP`、`tasks.stuck_suspected_at TIMESTAMP NULL`
- **新表**:无
- **新 API**:`POST /api/tasks/:id/dismiss-stuck`(用户点"不是卡住")
- **WS 事件**:`task:stuck_suspected`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 只读 stdout / stderr,不伪造任务状态;`tasks.status` 依然是 `running`
- **Unix + 本地优先** ✅ 在已有 Worker 循环里加一个检查,零新进程
- **默认安全 + 透明操作** ✅ 只提醒不介入;阈值可调;邮件通知默认关
- **优雅降级** ✅ 推断用纯正则;无 LLM 依赖;任一环节失败直接不打徽标
- **Worker Spawn 不动摇** ✅ 不改 spawn/exit 逻辑,只在 Worker idle 分支加检查

## 开放问题

1. 默认阈值 5 分钟是否合理?长任务(大 refactor)可能正常就沉默 15 分钟。是否按 task_type 分别设阈值?
2. "疑似卡住"后是否还要**继续自动升级**(比如再无输出 30 分钟 → "高度疑似 hang")?有用但会变复杂。
3. 是否要把"卡 permission"和"等 MCP"做区分提示,还是合并为"需要你的介入"?
4. 提醒文案在 UI / 邮件两端如何一致?是否同一份 `station-managed` 模板?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 直接减少"隐性浪费槽位"的时长,用户几天内就会遇到一次 |
| 落地难度 | 1 | 在 Worker 循环里加几行 + 一个字段 + 一个 WS 事件 |
| 风险 | 2 | 误报骚扰是主要风险;保守阈值 + 可 dismiss 可缓解 |
| 可降级性 | 5 | 关掉徽标逻辑就完全消失,`last_output_at` 字段留着无副作用 |
| 自我进化属性 | 3 | 不让 Station 变更聪明,但让它开始"注意到"自己的运行状态 |
