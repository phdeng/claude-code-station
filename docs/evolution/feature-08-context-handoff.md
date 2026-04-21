# Feature 08 — context-handoff

邮件 / Station UI / 本地 `claude` CLI 三端共享"当前关注任务"上下文,切端不丢线索。

## 用户故事

1. 作为用户,我在手机邮件上看到某个任务 failed 了一堆报错;回到电脑想在本地 `claude` 里继续调试,希望执行 `claude-station resume <task-id>` 能自动带入该任务的 prompt、最近 5 turn 摘要、相关文件路径。
2. 作为用户,我在 Station UI 把某个任务标为"正在处理",之后邮件回复默认关联到这个任务,而不是新建。
3. 作为不想学新命令的用户,我希望这套 handoff 是**选择性**的 —— 不标 active 就完全按现状走。

## 核心价值

当前 Station、邮件、本地 CLI 之间是割裂的信息孤岛。用户每次切端都要手动复制粘贴上下文,或者在脑子里 hold 住"我刚才想到哪"。没这个:多端使用的成本高到实际上只会在一端用。

## 交互流程

1. **Active Task 概念**:
   - UI 任务详情页"标记为活跃" 按钮 → 写入 `active_contexts(user_id, task_id, source='ui', set_at)`
   - 同一用户任何时刻只有一个 active task;重新标记自动覆盖旧的;有 TTL(默认 24 小时)。
2. **邮件侧**:
   - 收件匹配到 active task 时,IMAPPoller 优先把该邮件的 prompt 关联到该 task_id(新增为 followup)而不是新建任务
   - 邮件回复可在正文含 `@release` 显式取消 active 关联
3. **CLI 侧**:
   - 新命令 `claude-station resume <task-id>`,读取 SQLite 生成 "handoff bundle":最近 prompt + 最近 5 个 task_turns 摘要 + 涉及文件路径列表
   - 调用 `claude --resume <claude-session-id>` 如果有,否则 `claude` 带入 `STATION_HANDOFF_CONTEXT` 环境变量
4. **降级**:
   - 无 active task → 各端行为完全同现状
   - CLI 命令无法启动 `claude`(未安装) → 打印 handoff bundle 到 stdout,让用户自己复制
   - Claude session 丢失 → 只带 prompt 和文件列表

## 数据与依赖

- **新表**:`active_contexts(id, user_id, task_id, source, set_at, expires_at)`
- **新 API**:`POST/DELETE /api/active-context`、`GET /api/tasks/:id/handoff-bundle`
- **新 CLI 命令**:`claude-station resume <task-id>`
- **复用**:`tasks`、`task_turns`、`emails`;IMAPPoller 增关联逻辑
- **WS 事件**:`active_context:changed`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 真理仍是 tasks / emails 表;active_contexts 只是一个"当前关注"指针
- **Unix + 本地优先** ✅ 新命令是小工具,不驻留进程;数据在 SQLite
- **默认安全 + 透明操作** ✅ 非默认启用(需要用户主动标记);有 TTL;可随时释放;Audit Log 记关联变化
- **优雅降级** ✅ 每个降级路径都明确
- **Worker Spawn 不动摇** ✅ 不涉及 Worker 并发模型

## 开放问题

1. `claude-station resume` 到底是**包装 `claude` 二进制**启动子进程,还是**只打印 handoff bundle**让用户自己粘贴?前者体验好但耦合 Claude CLI 版本;后者朴素可靠。
2. 多设备场景怎么处理?用户在手机和电脑都标 active → 以最后一次为准?还是不支持多设备?
3. 邮件自动关联到 active task 会不会误伤 —— 用户想发新任务却被当 followup?需要明确标记("新任务"关键词 / 主题中含 `[NEW]`)。
4. Active TTL 24 小时合理吗?是否按"无活动多久就释放"的滑动窗口?
5. handoff bundle 里要不要带"最近失败的 stderr"?会让 bundle 变大,但对调试场景很有用。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 真正让多端协作可行;省下大量手动复制粘贴时间 |
| 落地难度 | 4 | CLI 与 `claude` 二进制的耦合是主要难点;邮件关联逻辑要考虑误伤 |
| 风险 | 3 | 邮件误关联、跨设备冲突、CLI 版本兼容 都是现实风险 |
| 可降级性 | 4 | 不标 active 就完全不触发;新 CLI 命令可不安装 |
| 自我进化属性 | 4 | 让 Station 从"孤立工具"变成"连接三端的神经"——架构性的协作增强 |
