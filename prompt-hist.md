
# cc-station UI原型开发
`use plan mode`

运用前端设针技能从零开始构建一款高级网页应用。这是一个全新项目目前并不存在任何现成的代码库。

- 要求:
  - 现代的用户界面一默认采用深色模式，并设有浅色模式切换选项拖拽操作。
  - 卡片创建与删除时的流畅动画效果
  - 空状态示意图当某一列中没有卡片时
  - 响应式-可在移动设备上使用触屏拖拽功能
  - 数据保存在localStorage中
  - 使用Vue.js 3 、vite、Tailwind CSS 和 yarn
  
着重于使这款应用看起来像一款经过精心打磨、具备生产质量的产品,而非一个教程演示版本。要追求类似Linear或Notion级别的设计品质。
在编写任何代码之前，应全面规划此项目。详细分解架构组件结构、状态管理方法、系统设计以
及实施顺序。


# cc-station 正式项目开发
`use plan mode`

基于已定稿的 `docs/ClaudeCodeStation-PRD.md` v0.3.1 和已交付的 `frontend/` UI 原型，正式进入后端与全链路集成的生产实现阶段。目标是交付一个能真实替代用户当前手动流程的"个人远程工作站"，不是 demo。

- 要求：
  - 严格对齐 PRD §15.1 的 13 项关键架构决策，局部实现不得推翻（Worker Spawn、严格项目模式、全局 Hook + 项目级 MCP/Skill、双角色邮件账号、LLM 分类等）
  - 后端技术栈：Node.js 24 + TypeScript + Fastify + better-sqlite3 + yarn workspaces
  - 前端沿用 `frontend/` 原型，去掉 localStorage 改接真 REST API + WebSocket 实时推送，UI 层零重写
  - Worker Spawn 模型：每项目一个 async 循环 Worker，全局并发槽位 `min(3, cores-1)`，项目内严格串行
  - 邮件通道：IMAP 轮询 + Claude Haiku 分类 + SMTP 通知合并窗口；双角色账号按 §6.5 严格分离
  - 项目管理严格对齐 `~/.claude/projects/`，不允许凭空创建；集成管理全程幂等（`_station_managed` 标记）
  - 安全默认：bind 127.0.0.1、bcrypt 单密码 + session cookie、Hook Token、邮件四层防御
  - CLI daemon：`claude-station start/stop/status/logs`，跨平台（macOS/Linux 优先，Windows 兼容）
  - 数据完全本地：SQLite + 首次启动自动 migration，不依赖任何云服务

交付标准按 PRD §13 的验收清单逐项闭环 —— 从 UI 创建任务到收到邮件通知 + 截图附件的完整闭环可跑、邮件回复自动入队、崩溃重启状态自动恢复、受管项目集成一键启用/禁用。品质对标 Linear / Notion 级成熟产品。

在编写任何代码之前，全面规划此项目并把两份规划产物**落盘到仓库**，供后续每个阶段对照执行：

1. **开发计划** → `docs/plan/` 目录
   - 按 PRD §13 的五阶段划分（MVP → LLM 分类与多 Worker → 完整任务生命周期 → 邮件中心 → 打磨）排出实施顺序
   - 每阶段一份 Markdown：`docs/plan/stage-0-monorepo.md` / `stage-1-mvp.md` / `stage-2-llm.md` / `stage-3-lifecycle.md` / `stage-4-email.md` / `stage-5-polish.md`
   - 每份至少包含：**本阶段目标**、**关键交付物清单**、**前置依赖**、**实施子任务（按顺序）**、**验收标志（DoD）**、**已识别风险与缓解**
   - 另加一份 `docs/plan/README.md` 作为总览索引，含整体架构决策、技术栈、monorepo 布局、跨阶段共享约定（shared-types 包、outbound 邮件强约束、mock 模式设计等）

2. **测试计划** → `docs/test/` 目录
   - `docs/test/README.md` 测试总策略（分层：单测 / 集成测 / 手工冒烟;工具选型：vitest + supertest;mock 模式覆盖）
   - `docs/test/unit.md` 单测清单 —— 每个 Service / 关键 util 列出要覆盖的路径（TaskService 状态机、LLMClassifier 兜底、IMAPPoller 四层过滤、AuthService 锁定等）
   - `docs/test/integration.md` 集成测清单 —— API 端点覆盖、outbound 邮件强约束双层校验、WebSocket 事件广播、Hook 端点 cwd 过滤等
   - `docs/test/smoke.md` 每阶段手工冒烟脚本 —— 对应 PRD §13 验收清单条目（UI→Worker→邮件闭环、崩溃恢复、双 tab WS 同步等）

规划文件先写先审，再开始动代码。每进入一个新阶段前,先重读对应 `docs/plan/stage-*.md` 刷新认知;每完成一个阶段,回 `docs/test/*.md` 对照验收标志自测。


# cc-station 新功能设计创新
`use plan mode`

基于 `docs/ClaudeCodeStation-PRD.md` v0.3.1 已交付的"个人远程工作站"主体，进行下一阶段迭代需求设计。目标是围绕 station 核心思想（PRD §1.5 设计哲学 + §15.1 已锁定决策）沉淀一组"让产品自我进化"的新功能需求 —— 不推翻既有架构，而是在其上生长出更聪明、更顺手、更主动的能力。本轮只产出需求文档，不写代码，后续由用户评审决定哪些落地。

- 设计原则（新功能必须全部对齐，违反即砍）：
  - **对齐真实源** — 不引入 Station 自建的"真理"，状态/项目/邮件依然以 `~/.claude/projects/`、邮箱、SQLite 为源
  - **Unix + 本地优先** — 单进程、小组件、可组合；不引入云服务/队列/Redis；数据落 `~/.claude/station/`
  - **默认安全 + 透明操作** — Station 注入的配置继续用 `_station_managed` 幂等标记；用户对自动化行为始终有知情权和关闭开关
  - **优雅降级** — 无网/无 LLM/无邮件凭据时仍可用；新功能必须有退化路径而非硬依赖
  - **Worker Spawn 不动摇** — 任何"智能化"都不改变"项目内串行、每任务独立 spawn claude -p、全局槽位 min(3, cores-1)"的并发契约

- 迭代方向（头脑风暴线索，可扩展、可合并、可砍）：
  - **自我进化** — Station 从用户实际使用中学习：任务成功率统计、失败模式聚类、常用 Prompt 模板沉淀、Skill 命中率、自动建议项目级 CLAUDE.md 补丁
  - **主动协助** — 基于任务/邮件历史的主动通知（非被动查询）："这个项目连续 3 次编译失败，要不要我整理错误摘要"、"今天 2 个任务超 30 分钟未动，疑似卡 permission"
  - **知识沉淀** — 把散落在任务日志里的调试路径、解决方案抽取为可检索的"项目记忆"，与 `~/.claude/projects/<proj>/memory/` 对齐
  - **协作增强** — 手机邮件 ↔ Station ↔ Claude CLI 三端的上下文延续、对话接力、截图/录屏自动归档
  - **运维自愈** — 失败任务自动诊断建议（只建议不代执行）、资源占用自适应、长跑任务优雅中断/断点续跑
  - **轻量生态** — Linear / GitHub Issue / Slack / Notion 的只读集成（只做通知与上下文注入，不做双向同步以规避复杂度）

- 输出结构（落盘到 `docs/evolution/`）：
  1. **`docs/evolution/README.md`** — 本轮迭代总纲：设计哲学对齐声明 + 候选功能一览表（名称 / 一句话价值 / 所属方向 / 预估复杂度 S/M/L / 对既有架构的侵入度 低/中/高）
  2. **`docs/evolution/feature-XX-<slug>.md`** — 每个候选功能一份，XX 两位序号，包含：
     - **用户故事** — 三条以内，具体到角色、场景、触发条件
     - **核心价值** — 不用这个功能用户要付出什么代价
     - **交互流程** — 从触发到反馈的全链路（含失败/降级路径）
     - **数据与依赖** — 新增/复用哪些表、API、WS 事件、外部服务
     - **原则自检** — 逐条对照上述 5 条设计原则，说明如何不违反
     - **开放问题** — 需要用户评审拍板的 2-5 个关键抉择
     - **评审打分自评** — 价值 / 落地难度 / 风险 / 可降级性 / "自我进化"属性，各 1-5 分 + 理由

- 硬约束：
  - **不写代码、不改 PRD**，仅产出需求文档
  - 产出 8-12 个候选功能，宁缺毋滥；不追求大而全 roadmap
  - 每份文档独立可评审 —— 用户可单独采纳某一个而不影响其它
  - 不引入新技术栈（继续 Fastify / Vue 3 / SQLite / yarn workspaces）；若某功能必须引入外部组件，在"开放问题"显式提出
  - 动笔前先列 8-12 个候选清单供用户确认，再逐份展开

评审标准："读完就能独立判断要不要做"，而不是"看起来很全但读完还是拍不了板"。