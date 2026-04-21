# cc-station 进化迭代候选功能集

本目录是 v0.3.1 之后"让产品自我进化"的需求评审集。每份 `feature-XX-*.md` 独立可评审 —— 你可以单独决定采纳某一个而不影响其它,也可以整组砍掉重来。

本轮**只产出需求文档**,不写代码、不改 PRD。评审通过的条目再进入 `docs/plan/stage-6+.md` 与 PRD 增补。

## 对齐声明

所有候选必须对齐以下五条硬原则(任何一条违反即砍),这些来自 [PRD §1.5](../ClaudeCodeStation-PRD.md) 的设计哲学和 §15.1 的 13 项已锁定决策:

1. **对齐真实源** — 不引入 Station 自建的"真理";状态/项目/邮件依然以 `~/.claude/projects/`、邮箱、SQLite 为源。
2. **Unix + 本地优先** — 单进程、小组件、可组合;不引入云服务/队列/Redis;数据落 `~/.claude/station/`。
3. **默认安全 + 透明操作** — Station 注入的配置继续用 `_station_managed` 幂等标记;用户对所有自动化行为始终有知情权和关闭开关。
4. **优雅降级** — 无网/无 LLM/无邮件凭据时仍可用;新功能必须有退化路径而非硬依赖。
5. **Worker Spawn 不动摇** — 任何"智能化"都不改变"项目内严格串行、每任务独立 spawn `claude -p`、全局槽位 `min(3, cores-1)`"的并发契约。

## 候选功能一览(50 条)

### 第一批 · 核心进化(F01-F12)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 01 | [task-insights-dashboard](feature-01-task-insights-dashboard.md) | 自我进化 | 任务成功率 / 耗时 / 失败模式统计面板 | S | 低 |
| 02 | [prompt-library](feature-02-prompt-library.md) | 自我进化 | 把高频成功 prompt 抽为可命名模板,一键复用 | M | 低 |
| 03 | [claude-md-suggester](feature-03-claude-md-suggester.md) | 自我进化 | 从项目任务历史生成 `CLAUDE.md` 补丁建议 | L | 中 |
| 04 | [stuck-task-detector](feature-04-stuck-task-detector.md) | 主动协助 | 任务长时间无输出时主动推断原因 | S | 低 |
| 05 | [failure-pattern-nudge](feature-05-failure-pattern-nudge.md) | 主动协助 | 连续失败时自动邮件摘要错误共性 | M | 低 |
| 06 | [project-memory-extractor](feature-06-project-memory-extractor.md) | 知识沉淀 | 从任务日志抽取调试路径写入 project memory | M | 中 |
| 07 | [session-replay](feature-07-session-replay.md) | 知识沉淀 | 按 task 回放 stdout + 截图 + hook 事件时间线 | M | 低 |
| 08 | [context-handoff](feature-08-context-handoff.md) | 协作增强 | 三端共享"当前关注任务"上下文 | M | 中 |
| 09 | [digest-mode](feature-09-digest-mode.md) | 协作增强 | 可选汇总模式替代每任务一封邮件 | S | 低 |
| 10 | [adaptive-slot-manager](feature-10-adaptive-slot-manager.md) | 运维自愈 | 按机器负载动态收紧/放开并发槽位 | S | 低 |
| 11 | [task-resumable-hint](feature-11-task-resumable-hint.md) | 运维自愈 | 失败任务生成"从此处继续"prompt 草稿 | M | 中 |
| 12 | [external-context-inject](feature-12-external-context-inject.md) | 轻量生态 | Linear/GitHub URL 自动只读抓取注入 prompt | M | 低 |

### 第二批 · 补缺(F13-F14)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 13 | [visual-timeline](feature-13-visual-timeline.md) | 知识沉淀 | 按项目/时间维度浏览截图相册,Haiku 可选打标签 | S | 低 |
| 14 | [failure-diagnostician](feature-14-failure-diagnostician.md) | 运维自愈 | 单任务失败后生成"可能原因+下一步"诊断卡片 | S | 低 |

### 第三批 · 自我进化延伸(F15-F19)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 15 | [user-behavior-profile](feature-15-user-behavior-profile.md) | 自我进化 | 基于行为建立本地用户画像,驱动其他模块默认推断 | M | 低 |
| 16 | [settings-auto-tuner](feature-16-settings-auto-tuner.md) | 自我进化 | 基于行为自动提出 Settings 调优建议,只建议不自动应用 | M | 低 |
| 17 | [llm-feedback-loop](feature-17-llm-feedback-loop.md) | 自我进化 | 统一 LLM 建议反馈回路,让所有 LLM 功能共享"用户偏好" | M | 中 |
| 18 | [skill-heatmap](feature-18-skill-heatmap.md) | 自我进化 | 项目 Skill 调用热度图,辅助治理"装了没用" | S | 低 |
| 19 | [task-cost-tracker](feature-19-task-cost-tracker.md) | 自我进化 | 任务级 Claude API 成本估算,配月度预算警告 | S | 低 |

### 第四批 · 主动协助延伸(F20-F23)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 20 | [quiet-hours-scheduler](feature-20-quiet-hours-scheduler.md) | 主动协助 | 定义静默时段,非紧急邮件延迟到活跃窗 | S | 低 |
| 21 | [desktop-notification](feature-21-desktop-notification.md) | 主动协助 | 本机系统通知通道,替代部分邮件场景 | S | 低 |
| 22 | [weekly-highlight-report](feature-22-weekly-highlight-report.md) | 主动协助 | 每周自动生成"本周亮点"报告,可邮件发送 | S | 低 |
| 23 | [anomaly-detector](feature-23-anomaly-detector.md) | 主动协助 | 异常行为侦测(重试/失败率突增/凭据错误)统一告警 | M | 低 |

### 第五批 · 知识沉淀延伸(F24-F28)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 24 | [memory-search](feature-24-memory-search.md) | 知识沉淀 | 全文检索已沉淀 memory,可在任务创建时智能推荐相关 memory | M | 低 |
| 25 | [memory-drift-detector](feature-25-memory-drift-detector.md) | 知识沉淀 | 检测 memory 与代码现实的漂移,标记"过时候选" | M | 中 |
| 26 | [cross-task-log-search](feature-26-cross-task-log-search.md) | 知识沉淀 | 跨任务日志 FTS5 全文搜索,保存常用查询 | M | 低 |
| 27 | [structured-event-index](feature-27-structured-event-index.md) | 知识沉淀 | 从 Claude 输出抽取 PROGRESS / SHOT / tool_use 结构化事件 | M | 中 |
| 28 | [task-report-generator](feature-28-task-report-generator.md) | 知识沉淀 | 任务完成自动生成 Markdown 报告,可导出分享 | M | 低 |

### 第六批 · 协作增强延伸(F29-F32)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 29 | [email-thread-grouping](feature-29-email-thread-grouping.md) | 协作增强 | 邮件按 RFC 线程归组,支持 UI 回复 | S | 低 |
| 30 | [email-reply-quickactions](feature-30-email-reply-quickactions.md) | 协作增强 | 通知邮件嵌入"打回/采纳/取消"一次性签名 URL | M | 中 |
| 31 | [remote-upload-staging](feature-31-remote-upload-staging.md) | 协作增强 | 邮件附件入 Station,任务可引用 | M | 中 |
| 32 | [guest-readonly-share](feature-32-guest-readonly-share.md) | 协作增强 | 生成临时只读链接,客户/同事可看任务结果 | M | 中 |

### 第七批 · 运维自愈延伸(F33-F38)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 33 | [task-dependency-graph](feature-33-task-dependency-graph.md) | 运维自愈 | 任务依赖 DAG 调度(A 完成后才跑 B),不改 Worker Spawn | M | 中 |
| 34 | [log-secret-scrubber](feature-34-log-secret-scrubber.md) | 运维自愈 | 任务日志入库前自动脱敏 secret | S | 低 |
| 35 | [data-retention-policy](feature-35-data-retention-policy.md) | 运维自愈 | 按类型 × 时间策略自动归档/删除老数据 | M | 中 |
| 36 | [backup-automation](feature-36-backup-automation.md) | 运维自愈 | 定时本地备份 station.db + 附件,支持 sha256 校验 | S | 低 |
| 37 | [integration-drift-watcher](feature-37-integration-drift-watcher.md) | 运维自愈 | 监控受管配置文件被外部手改的漂移 | M | 低 |
| 38 | [db-health-monitor](feature-38-db-health-monitor.md) | 运维自愈 | SQLite 健康指标监控,给 VACUUM / 归档建议 | S | 低 |

### 第八批 · 轻量生态延伸(F39-F41)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 39 | [github-pr-deep-context](feature-39-github-pr-context.md) | 轻量生态 | GitHub PR 深度上下文:diff / review / CI 注入 prompt | M | 低 |
| 40 | [webhook-inlet](feature-40-webhook-inlet.md) | 轻量生态 | 通用 Webhook 入口,第三方可触发任务 | M | 低 |
| 41 | [slack-thread-reader](feature-41-slack-thread-reader.md) | 轻量生态 | 只读监听 Slack 频道/thread 作为上下文或触发 | M | 低 |

### 第九批 · 任务输入层(F42-F44)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 42 | [voice-to-task](feature-42-voice-to-task.md) | 任务输入 | 前端按住录音 → Web Speech 转文本 → 任务 prompt | S | 低 |
| 43 | [batch-task-import](feature-43-batch-task-import.md) | 任务输入 | CSV / YAML / JSON 一次批量导入任务 | S | 低 |
| 44 | [smart-paste-error-handler](feature-44-smart-paste-error-handler.md) | 任务输入 | 识别粘贴的 stack trace / diff,自动套"修复/review"模板 | S | 低 |

### 第十批 · UI 体验(F45-F47)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 45 | [command-palette-keyboard](feature-45-command-palette.md) | UI 体验 | Cmd+K 命令面板,全键盘操作所有常用动作 | S | 低 |
| 46 | [permission-preapproval](feature-46-permission-preapproval.md) | UI 体验 | Claude 常见 permission prompts 可预批白名单 | L | 中 |
| 47 | [log-live-tail](feature-47-log-live-tail.md) | UI 体验 | 任务详情页实时 tail 模式,日志新行自动滚动 | S | 低 |

### 第十一批 · 治理与国际化(F48-F50)

| # | 名称 | 方向 | 一句话价值 | 复杂度 | 侵入度 |
|---|------|------|------------|--------|--------|
| 48 | [audit-export](feature-48-audit-export.md) | 治理 | 审计日志全文检索 + JSONL/CSV/PDF 导出,带 hash 签名 | S | 低 |
| 49 | [data-export-portability](feature-49-data-export-portability.md) | 治理 | 全站数据可移植导出(JSON + 附件 + manifest),支持恢复 | M | 低 |
| 50 | [ui-i18n](feature-50-ui-i18n.md) | 国际化 | UI / 邮件 / prompt 语言独立配置,默认 zh-CN + en-US | S | 低 |

## 侵入度定义

- **低** — 只新增表 / API / UI 路由,不改现有 Service 核心路径
- **中** — 需要修改 TaskService / IMAPPoller / Worker / EmailService 之一的主流程
- **高** — 触及 Worker Spawn 契约或项目发现机制(本批无此类候选)

## 评审建议路径

每份文档末尾有 5 维自评分(价值 / 落地难度 / 风险 / 可降级性 / 自我进化属性,各 1–5 分)。建议按以下顺序扫:

1. **先看"评审打分自评"** — 排除明显低价值 / 高风险的
2. **再看"开放问题"** — 拍不拍得了板?拍不了板的先搁置
3. **最后看"交互流程 + 原则自检"** — 确认能不能真的对齐

采纳后进入 `docs/plan/stage-6+.md` 排期,并按需补 PRD 章节。

## 推荐落地路径(建议,非强制)

**第一波(基础)** — 不依赖其他新功能:F01 / F06 / F09 / F36 / F47

**第二波(能力扩展)** — 依赖第一波:F02 / F04 / F14 / F34 / F35 / F44

**第三波(自我进化闭环)** — 依赖前两波的数据:F03 / F15 / F16 / F17 / F22 / F25

**第四波(生态+协作)** — 独立迭代:F10 / F12 / F13 / F19 / F20 / F21 / F28 / F29 / F30 / F32 / F33 / F43 / F45 / F48 / F49 / F50

**评估后再议** — 依赖外部 API / 网络暴露较重:F31 / F39 / F40 / F41 / F42 / F46

## 与现有 PRD 的关系

- **不重写** — 现有 §1–§15 继续生效,本轮只是 v0.3.1 之上的增量
- **接受章节** — 采纳的 feature 会以新的 §16.x(命名待定)补进 PRD,并与现有表结构/API 对齐
- **不扩数据模型核心表** — 所有候选都只新增表或字段,不改 `tasks / projects / emails` 主骨架

## 本批"刻意不做"的方向

- **跨机器同步** — 违反"本地优先",F49 提供用户主导的迁移即可
- **桌面 App 打包** — 发行工程非产品能力
- **多用户/团队协作** — 颠覆现有单密码 bcrypt 安全模型,暂不考虑
- **双向外部系统同步** — F39/F41 明确只读,双向同步复杂度与"小而美"定位相悖
- **Claude Code 插件市场** — 应交给 Claude Code 官方生态

这些不做不是"以后不做",是**本轮聚焦**的结果。
