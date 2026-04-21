# Feature 28 — task-report-generator

单任务完成后自动生成"Markdown 报告":prompt 复述 + 关键步骤 + 产出 + 截图 + 下一步建议;可导出分享。

## 用户故事

1. 作为团队汇报的开发者,完成一个较复杂任务后希望一键导出"我让 Claude 做了什么 + 怎么做的 + 结果",直接贴进 Slack / 周会。
2. 作为复盘习惯强的用户,希望每个重要任务都有标准化的"报告",沉淀成项目文档的一部分。
3. 作为严谨用户,希望报告只基于任务真实数据生成,不虚构;有明确模板不让 Haiku 天马行空。

## 核心价值

任务完成后的产物散落在 stdout / screenshots / 代码 diff 里,用户想分享/归档要自己拼凑。F28 把这些聚合成标准化产物,是"把任务结果从 Claude 的私人过程变成公开资产"的核心功能。没这个:任务价值停在"代码改动",看不到"决策过程"。

## 交互流程

1. 任务 `done` 后,Settings 里若开启"自动生成报告",ReportGenerator 触发:
   - 聚合:prompt、关键 PROGRESS 标记、主要 tool_use、截图缩略图、最终输出摘要
   - 调 Haiku 用固定模板渲染 Markdown:`{task_summary, what_claude_did, outputs, recommended_next_steps, screenshots_embedded}`
   - 报告写入 `task_reports` 表,也保存为 `<project>/.station/reports/task-<id>.md`(可配)
2. 任务详情页新增"报告"页签:
   - 展示渲染后的 Markdown
   - 按钮:复制 Markdown / 复制 HTML / 下载为 .md 文件 / 重新生成
3. **手动触发**:已完成任务也可点"生成报告"
4. **失败降级**:
   - Haiku 不可达:退化为"结构化模板填充"(纯拼接任务元数据,无叙述)
   - 任务数据不全:部分 section 显示"数据缺失"
5. **隐私**:报告只落本机;不自动外发;复制/下载由用户主动触发

## 数据与依赖

- **新表**:`task_reports(id, task_id, generated_at, content_md TEXT, template_version, confidence REAL)`
- **新 API**:
  - `GET /api/tasks/:id/report`
  - `POST /api/tasks/:id/report/regenerate`
  - `GET /api/tasks/:id/report/export?format=md|html`
- **复用**:`tasks`、`task_logs`、`task_events`(F27)、`screenshots`
- **WS 事件**:`task_report:ready`
- **外部服务**:Haiku(可选)

## 原则自检

- **对齐真实源** ✅ 报告是派生,原始 tasks / logs / screenshots 不变
- **Unix + 本地优先** ✅ 生成 + 存储全本地;文件落项目目录 `.station/reports/`
- **默认安全 + 透明操作** ✅ 默认关;用户主动触发或显式开启自动;文件不自动外发
- **优雅降级** ✅ 无 LLM 退化为模板填充
- **Worker Spawn 不动摇** ✅ 报告生成是后事件,与调度无关

## 开放问题

1. **模板版本化** — 用户升级 Station 后模板变了,老报告要不要重新生成?建议保留旧版本,按需再生成。
2. **项目目录 vs Station 目录** — 报告写到项目下会污染项目 git 仓库;写到 Station 内部目录则不易分享。建议默认项目下 `.station/reports/`(gitignore 建议加),用户可切。
3. **自动生成触发条件** — 所有 done 任务都生成?成本高;建议只对 `duration > 5min` 或用户标记"important" 的任务生成。
4. **Haiku 虚构风险** — LLM 可能在报告里编造细节;如何限制?建议严格 schema + "只能用以下原始数据"的 system prompt。
5. **多语言报告** — 中文用户 vs 英文用户要切不同语言?建议基于 F50 的 i18n 设置。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 团队/分享场景价值大;个人纯写代码场景需求弱 |
| 落地难度 | 3 | 模板设计 + Haiku prompt + 导出格式,工程量中等 |
| 风险 | 3 | Haiku 虚构是主要风险;靠 schema 约束 + "仅使用原始数据"兜底 |
| 可降级性 | 5 | 关闭后不影响任何其他功能 |
| 自我进化属性 | 2 | 输出型功能;不直接让 Station 更聪明 |
