# Feature 27 — structured-event-index

从 Claude 输出里抽取结构化事件([PROGRESS:x] / [SHOT:path] / [TOOL:name] / [THINKING:...])建专表索引,让"任务里某阶段发生了什么"可按事件类型检索。

## 用户故事

1. 作为回溯调试路径的用户,希望能看某任务内所有 [PROGRESS] 标记的列表,而不是从几百行 stdout 里翻。
2. 作为分析 Claude 工具使用模式的用户,希望查"最近 30 天哪些任务调用了 shell_exec"、"平均每个任务调多少次 edit_file"。
3. 作为画性能图的用户,希望每个事件有精确时间戳,方便分析 thinking / tool_use / text 时长分布。

## 核心价值

Claude 输出是文本流,但里面嵌了很多结构化信号(PROGRESS / SHOT / tool use 标记)。F27 把这些提取为一等数据,让 F01 / F07 / F13 / 性能分析等依赖它们的功能不用每次都解析全量 logs。没这个:所有想用"Claude 行为"做分析的功能都要重复实现解析逻辑,性能开销和代码重复都高。

## 交互流程

1. StructuredEventExtractor:
   - 任务完成时(或 stream 中增量)扫 task_logs
   - 识别已知模式:`[PROGRESS: ...]`、`[SHOT: ...]`、Claude 的 tool_use block、[THINKING: ...] 开始/结束等
   - 事件写入 `task_events` 表,关联 task_id + 时间戳
2. 前端**任务详情页**新增"事件时间线"页签:
   - 按类型筛选(PROGRESS / SHOT / TOOL_USE / THINKING)
   - 点击事件跳转到原 log 位置
3. **全局视图**:
   - `/events` 页提供跨任务事件查询(项目 / 时间 / 类型 / 工具名)
4. **性能分析**(可选子功能):
   - 基于 THINKING / TOOL_USE 时长,画任务的"stage 分布"瀑布图
5. **失败降级**:
   - 模式识别失败(Claude 输出规范变更):保留未知事件作 `raw` 类型入表,不丢数据
   - 性能图依赖事件时长无法解析时:仅列事件不画图

## 数据与依赖

- **新表**:`task_events(id, task_id, event_type ENUM, event_subtype, payload JSON, occurred_at, source_line_range)`
- **新 API**:
  - `GET /api/tasks/:id/events?type=`
  - `GET /api/events/search?q=&type=&projectId=`
  - `GET /api/tasks/:id/performance` — 瀑布图数据
- **复用**:`task_logs`、`tasks`、`screenshots`
- **WS 事件**:`task:event_extracted`(可选增量推送)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 事件是从 logs 解析的派生数据;logs 本身不变
- **Unix + 本地优先** ✅ 纯解析,无外部
- **默认安全 + 透明操作** ✅ 事件只读;用户可手动触发重新解析
- **优雅降级** ✅ 模式变更退化为 raw 保留;解析失败不阻塞任务
- **Worker Spawn 不动摇** ✅ 解析在任务完成后异步跑,与 Worker 隔离

## 开放问题

1. **事件模式规范** — 当前 PROGRESS / SHOT 是 Station 约定,Claude tool_use 是 API 规范;两套标准如何统一?建议 `event_type` 枚举包含两者前缀区分。
2. **增量 vs 批量解析** — 任务跑时实时解析(WS 即时推送) vs 任务完成后一次解析?前者体验好但复杂,建议 v1 任务完成后解析,v2 考虑增量。
3. **事件数据量** — 大任务可能产生上千事件,入库压力;是否批量 insert 优化?
4. **与 F13 相册联动** — SHOT 事件带文件路径,F13 相册是否直接从 task_events 查?建议是,避免重复解析。
5. **Claude 输出规范演进** — 未来 Claude 可能换 tool_use 标记方式,解析器需版本化;如何维护?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 对深度用户价值高(性能分析 / 行为洞察);浅用户感知弱 |
| 落地难度 | 3 | 模式识别 + 批量入库 + 查询 API,工程量中等 |
| 风险 | 2 | 模式误判可能丢事件;raw 兜底缓解 |
| 可降级性 | 5 | 关闭索引后原 logs 仍完整可查 |
| 自我进化属性 | 4 | 结构化事件是多个分析型功能的基础底座 |
