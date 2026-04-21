# Feature 22 — weekly-highlight-report

每周末自动生成"本周亮点"报告:最有价值的完成任务、最耗时的失败、主要学到的教训;纯本地聚合 + 可选 LLM 润色。

## 用户故事

1. 作为每周写周报的开发者,希望 Station 周日晚 21:00 自动发一封"本周 Station 工作小结",我只需微调就能作为周报素材。
2. 作为关心自身成长的用户,希望每周看到"本周花了多少时间调试、解决了什么新类型的 bug",而不是散落的任务列表。
3. 作为希望保留记录的用户,希望亮点报告归档在 Station 本地,可按周翻阅形成"个人工作日志"。

## 核心价值

F10 daily-digest 是"昨天发生了什么",偏流水账;F22 是"这周学到了什么",偏复盘。流水账和复盘是两种认知负担完全不同的产物。没这个:用户每周末自己手动复盘,负担足够大以至于最后放弃。

## 交互流程

1. WeeklyReportGenerator 每周日 21:00(可配)触发:
   - 拉本周 tasks / diagnoses / memory_drafts / patches
   - 本地 SQL 聚合:任务总数 / 成功率 / 总耗时 / 各项目分布 / Top 3 失败类型 / 本周完成的最长任务 / 本周新建的 memory / patches
   - 可选:Haiku 把这些结构化数据润色成"用第一人称叙述的周报初稿"
2. 报告写入 `weekly_reports` 表 + 可选 HTML 邮件(Settings 开关)
3. 前端 `/reports/weekly` 页按周归档,可切换周、编辑、导出 Markdown
4. **失败降级**:
   - Haiku 不可达:只产出"结构化表格式报告",不做文字叙述
   - 本周任务数 < 5:不生成报告(或生成"数据不足"占位)
5. **不做的**:不外发到第三方(如 Notion / Slack)—— 违反本地优先

## 数据与依赖

- **新表**:`weekly_reports(id, week_start_date, stats_json, narrative_md TEXT NULL, generated_at, email_sent_at NULL)`
- **新 API**:
  - `GET /api/reports/weekly?year=&week=`
  - `POST /api/reports/weekly/generate-now` — 手动触发
  - `GET /api/reports/weekly/:id/export?format=md`
- **复用**:所有 F01 / F11 / F06 / F14 的数据源;EmailService
- **WS 事件**:`weekly_report:ready`
- **外部服务**:Haiku(可选)

## 原则自检

- **对齐真实源** ✅ 报告是派生聚合,所有原始数据可追溯
- **Unix + 本地优先** ✅ 生成 + 存储全本地;导出为 MD 文件放本机
- **默认安全 + 透明操作** ✅ 默认不发邮件只归档;用户可编辑报告;可关闭整个功能
- **优雅降级** ✅ 无 LLM 退化为表格式;样本不足不生成
- **Worker Spawn 不动摇** ✅ 后台周期任务,与 Worker 池隔离

## 开放问题

1. **"亮点"的判定** — 最长任务?最高成本任务?最多 patches 来自的项目?建议多维度呈现而非单一排序。
2. **Haiku 润色 prompt 设计** — 叙述风格 first-person vs third-person?用户可否选"正式 / 轻松 / 技术"等语调?
3. **与邮件 digest / Daily 的关系** — 日报(F10)+ 周报(F22)是否让用户疲劳?建议两者独立开关,让用户自选。
4. **历史重生成** — 更新了 Haiku prompt 后,是否允许重新生成历史周报?建议可以,但保留旧版本(不覆盖)。
5. **隐私** — 报告若包含 prompt 片段,可能含敏感内容;导出时是否提示用户检查?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 对"每周复盘"习惯的用户价值大;无此习惯的用户不会打开 |
| 落地难度 | 2 | 聚合 SQL + 可选 Haiku + 归档 UI,工程量小 |
| 风险 | 1 | 只读只生成,无任何副作用 |
| 可降级性 | 5 | 关闭即完全消失,已生成报告保留 |
| 自我进化属性 | 3 | 让用户定期反思使用模式,间接驱动其他改进 |
