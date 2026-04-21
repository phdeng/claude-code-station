# Feature 14 — failure-diagnostician

单任务失败后自动生成"可能原因 + 下一步建议"诊断卡片;只建议不代执行,与 F05 的集群视角互补。

## 用户故事

1. 作为用户,单个任务 failed 时我想马上知道"stderr 里到底说了啥、最可能的根因是什么、要不要改 prompt",而不是翻 200 行日志自己 grep。
2. 作为不太会读 Node / Rust 报错的用户,希望 Station 把 stderr 翻译成"人话 + 下一步建议",我直接照做或拒绝。
3. 作为严谨用户,我要求诊断**只展示,绝不自动重跑**,也不修改 prompt;采纳建议是我主动点"应用为新任务"。

## 核心价值

F05(failure-pattern-nudge)解决的是"**模式**:同类连败是否值得一起看",但单次失败用户还是面对原始日志。F14 填补"**首次失败就有人话解释**"的空白,等于 Station 替你做第一轮 log 精读。没这个:用户失败后要么盲重跑(浪费),要么盯着长 log 自己猜。

## 交互流程

1. 任务状态 `running → failed` 时,DiagnosisService 触发:
   - 拉最后 2KB stderr + 最后 1KB stdout + 任务 prompt + exit_code
   - 调 Haiku,固定 schema:`{likely_cause, severity ENUM[config|env|code|llm|external], next_steps: [...], confidence, similar_past_task_ids}`
   - `similar_past_task_ids` 对比 F01 失败分类缓存,引用过去同类任务链接
2. 诊断入 `task_diagnoses` 表,推 WS `task:diagnosed`
3. 任务详情页在 error 旁出现"🔍 诊断"卡片:
   - 顶部一句话结论
   - 三段式:可能原因 / 下一步建议 / 同类历史
   - 底部两个按钮:"基于建议创建新任务"(复用 F11 续跑逻辑) / "标记诊断有用/无用"(feedback,为 F17 提供数据)
4. **失败降级**:
   - Haiku 不可达 → 展示"原始 stderr 最后 30 行 + 常见 exit_code 含义表"(本地小知识库)
   - confidence < 0.5 → 仍展示建议但明确标"低置信,建议人工审"
   - 任务已无 stderr(OS 层 kill 无捕获) → 诊断卡片给出"任务进程被强制终止,无输出可分析"

## 数据与依赖

- **新表**:`task_diagnoses(id, task_id, generated_at, payload JSON, confidence REAL, user_feedback ENUM[useful|useless|null])`
- **新 API**:
  - `GET /api/tasks/:id/diagnosis`
  - `POST /api/tasks/:id/diagnosis/feedback`
  - `POST /api/tasks/:id/diagnosis/regenerate` — 手动重新诊断
- **WS 事件**:`task:diagnosed`
- **复用**:`tasks`、`task_logs`;F11 的续跑 API;F01 的失败分类索引
- **外部服务**:Haiku(必须,可降级为本地小知识库)

## 原则自检

- **对齐真实源** ✅ 不改任务状态,不隐藏真实 error;诊断作为附加视图展示
- **Unix + 本地优先** ✅ Station 内部同步服务,无外部组件
- **默认安全 + 透明操作** ✅ 绝不自动重跑;"基于建议创建新任务"必须用户点击;所有诊断入表可审计;可全局关闭
- **优雅降级** ✅ 无 LLM 退化为本地知识库 + 原始 log;低置信明确标注
- **Worker Spawn 不动摇** ✅ 诊断是任务后事件,完全不触碰 Worker 调度

## 开放问题

1. **与 F05 重叠边界** — F14 是单任务诊断,F05 是集群摘要;它们写入是否共享一张诊断表?建议独立,因为 F05 跨任务、F14 单任务,查询维度不同。
2. **confidence 阈值** — 0.5 是否合理?低置信诊断有时反而更"诚实"(承认自己不确定)。是否应该展示所有诊断但显著标注不确定性?
3. **诊断复用** — 同一任务重新打回再失败,是否自动跑新诊断还是比对上次?频繁失败的任务可能产生诊断堆积。
4. **本地知识库内容** — 无 LLM 时的 exit_code 含义表要覆盖哪些?Node / Python / Rust / Go / Shell?是否作为 Station 的"内置字典"?
5. **feedback 数据用途** — user_feedback 是否要反向影响下次 Haiku prompt?这会构造"用户品味"学习回路,但也可能让 Station 逐渐固化某种偏见。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 失败是每个用户都会遇到的高频事件,即时翻译 log 显著提效 |
| 落地难度 | 3 | 诊断 prompt 设计 + 本地知识库 + 反馈回路都要做,但各部分独立 |
| 风险 | 2 | 主要风险是诊断误导用户做错修复;靠"只建议不代执行"兜底 |
| 可降级性 | 4 | 无 LLM 可降级为知识库;全关开关可用 |
| 自我进化属性 | 4 | feedback 数据可反哺 Haiku prompt 和 F01 分类器 |
