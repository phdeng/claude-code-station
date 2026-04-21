# Feature 33 — task-dependency-graph

允许用户声明任务间依赖(A 完成后才跑 B),Station 按 DAG 调度;**不违反**"项目内串行 + 全局槽位 min(3, cores-1)"契约,只是在待执行队列里选可跑任务时尊重依赖。

## 用户故事

1. 作为规划多步工作的用户,我想一次提交 5 个任务:先 "升级依赖"(A),A 完了再"跑测试"(B),B 通了再"提 PR"(C)。中间任一失败后续自动不跑。
2. 作为并行规划的用户,希望 "写后端 A" 和 "写前端 B" 并行,完成后合并到"联调 C"。
3. 作为希望零心智负担的用户,如果不声明依赖,完全保持现状(默认无依赖,按 urgency + FIFO 调度)。

## 核心价值

当前用户多步工作要么手动守着一个完了再开下一个,要么并行跑但无法表达"A 后再 B"。F33 让用户**声明**而非**手动编排**。没这个:多步工作负担最终落在用户身上,Station 做不成"指挥官的作战地图"。

## 交互流程

1. tasks 表增 `depends_on JSON`(task_id 数组)字段;空数组 = 无依赖
2. 任务创建 UI:
   - "依赖其他任务"下拉,可多选本项目内 pending/running 任务
   - 展示 mini DAG 可视化(选中的依赖画成图)
3. TaskWorkerPool 取任务 SQL 增加条件:
   - `status = 'pending' AND (depends_on IS NULL OR all dependencies.status = 'done')`
   - 依赖中任一为 `failed` / `cancelled` → 当前任务状态转 `blocked`(新状态),不执行
4. **执行中反馈**:WS 事件 `task:unblocked`(依赖满足时)
5. **阻塞任务管理**:`/tasks?status=blocked` 显示所有被阻塞任务,用户可"解除阻塞"(强制跑)或"跟着失败"(标 cancelled)
6. **失败降级**:
   - 循环依赖检测:创建时静态校验(DFS);发现循环则拒绝创建
   - 依赖的任务被删:当前任务状态转 `blocked_orphan`,UI 明显标记

## 数据与依赖

- **新字段**:`tasks.depends_on JSON`、状态枚举扩展 `blocked` / `blocked_orphan`
- **新 API**:
  - `POST /api/tasks/:id/unblock`
  - `GET /api/tasks/:id/dependency-graph` — 返回 DAG 数据
- **复用**:`tasks`、TaskWorkerPool
- **WS 事件**:`task:unblocked`、`task:blocked_orphan`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 依赖写在 tasks 表,与 status 并列;调度器读取后决定
- **Unix + 本地优先** ✅ 无外部工作流引擎(不上 Airflow)
- **默认安全 + 透明操作** ✅ 默认无依赖;循环依赖创建时拒绝;blocked 状态显式可见
- **优雅降级** ✅ 依赖不可达(任务被删)标 orphan,用户可手动解除
- **Worker Spawn 不动摇** ✅ **关键** — 只影响"取任务条件",不改 Worker Spawn / 项目内串行 / 全局槽位

## 开放问题

1. **跨项目依赖** — A 在 `project-a`, B 在 `project-b` 依赖 A。技术上可行,但会让调度复杂。建议 v1 只支持**同项目**依赖,v2 再考虑跨项目。
2. **依赖级联失败** — A 失败后 B / C 怎样?默认 cancelled;是否允许"即使上游失败也跑"(`continue_on_failure` 选项)?建议 v1 只做 cancelled,v2 加选项。
3. **依赖延迟** — A 完成到 B 开始之间的等待时间(取任务轮询间隔)是否要优化?当前默认轮询应该够快,不必特殊优化。
4. **可视化复杂度** — 5+ 依赖的 DAG UI 怎么画?建议基于 dagre.js + mermaid style,但这又破坏"不引图表库";建议手写 SVG 或接受 mermaid 渲染。
5. **UI 创建体验** — 多任务批量提交 + 依赖声明,UI 如何不笨重?建议提供"任务批量模式",一次填多个任务 + 依赖连线。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 多步工作的用户提效明显;一次性任务用户感知弱 |
| 落地难度 | 3 | 调度 SQL + 循环检测 + UI DAG 可视化是主要工程量 |
| 风险 | 2 | 阻塞死锁 / orphan 处理需小心,但有 UI 兜底 |
| 可降级性 | 5 | 不声明依赖就等于不用 F33,完全向后兼容 |
| 自我进化属性 | 2 | 功能扩展,不是学习型 |
