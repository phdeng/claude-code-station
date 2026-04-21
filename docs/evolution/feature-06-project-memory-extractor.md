# Feature 06 — project-memory-extractor

从 done 任务的日志里抽取"问题现象 / 定位过程 / 最终修复"三段式记忆,用户审核后写入项目目录 `.claude/memories/`。

## 用户故事

1. 作为用户,我刚用 Station 解决了一个花了 40 分钟的偏门 webpack 问题;希望它自动把"现象+定位+修复"抽出来存成一份 memory,下次新任务 Claude 能读到。
2. 作为严谨用户,我不允许 Station 未经确认就写项目文件;所有抽取只产生"待审草稿",我 review 后才真正落盘。
3. 作为新接触项目的协作者,我希望能看到 Station 积累的 memories,快速了解"这个项目以前踩过哪些坑"。

## 核心价值

当前每个 task 的调试路径只存在 `task_logs` 里,查阅门槛高且不被 Claude 复用。把它们沉淀成 Claude 原生能读的 memory 文件,就让每次调试都变成"永久资产",避免重复踩坑。这是本轮最贴近"知识沉淀"精神的一条。

## 交互流程

1. **触发**:done 任务在完成后若满足:
   - `task_type ∈ {bugfix, debug, triage}` 或用户手动勾选
   - 任务时长 > 阈值(默认 5 分钟,避免琐事也抽取)
2. **抽取**:Haiku 固定 schema:`{phenomenon, investigation_steps, root_cause, fix, confidence}`;confidence < 0.5 直接丢弃。
3. **待审草稿**:入 `memory_drafts` 表,`/projects/:id/memories` 页面列待审列表。
4. **写入路径**:用户 accept 后,Station 写到 `<project>/.claude/memories/station-extracted/YYYY-MM-DD-task-<id>.md`,文件头加 `<!-- station-managed: task-<id> -->`。
5. **降级**:
   - Haiku 不可达 → 不抽取,任务正常 done,无异常。
   - 项目 `.claude/` 不存在 → 提示用户是否允许创建(一次性确认)。
6. **检索**(可选子功能):`/projects/:id/memories` 支持关键词搜索已落盘 memories,方便用户自己翻。

## 数据与依赖

- **新表**:`memory_drafts(id, task_id, project_id, created_at, content_json, status ENUM[pending|accepted|rejected])`
- **新 API**:`GET/POST /api/memories`、`POST /api/memories/:id/accept`、`POST /api/memories/:id/reject`
- **复用**:`tasks`、`task_logs`、`task_turns`
- **WS 事件**:`memory_draft:new`
- **外部服务**:Claude Haiku(必须)
- **磁盘**:写 `<project>/.claude/memories/station-extracted/`

## 原则自检

- **对齐真实源** ✅ Claude 原生就有 `~/.claude/projects/<p>/memory/` 约定;本功能是对它的补充,不自建结构
- **Unix + 本地优先** ✅ 文件就在项目里;Station 只是生成器
- **默认安全 + 透明操作** ✅ 全部待审;`station-managed` 标记让手动删除/修改可识别;可彻底关闭
- **优雅降级** ✅ 无 LLM 不抽取;写文件前若冲突(用户已有同名文件)停止,不覆盖
- **Worker Spawn 不动摇** ✅ 抽取是 Station 内部调用,不走 Worker

## 开放问题

1. memory 文件路径:写到 `.claude/memories/station-extracted/` 还是直接写 `.claude/memories/`?前者明确"Station 产出",后者更贴近 Claude 原生约定(但边界模糊)。
2. Claude 原生是否已有某个 memory 目录规范?本功能要不要严格跟它对齐(PRD §15.1 "对齐真实源")?**需要查证 Claude Code 当前文档**。
3. 是否要支持**跨项目检索**(在项目 A 查询包含 webpack 关键词的所有 memory)?这会弱化"项目级"边界。
4. 抽取 confidence 低的 draft 是否依然展示,让用户自己判断?
5. 用户接受后是否自动把 memory 文件加入 git?还是完全不碰 git?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 真正让调试变成可复利资产;但用户需要养成审阅习惯 |
| 落地难度 | 3 | 抽取 prompt 设计 + 待审 UI + 磁盘写入约定;`.claude/` 目录规范要查证 |
| 风险 | 3 | 主要风险是抽取质量差导致 memory 污染 Claude 决策;靠待审 + station-managed 标记兜底 |
| 可降级性 | 4 | 可关;已写的 memory 文件留在项目里,用户可手动删 |
| 自我进化属性 | 5 | 每个解决过的问题都沉淀为"下次可用"的资产,复利效应最强 |
