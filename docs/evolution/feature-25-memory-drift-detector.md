# Feature 25 — memory-drift-detector

定期检测 memory 文件与当前代码现实的"漂移":当 memory 声称的行为 / 文件路径 / 依赖版本与代码库实际不符时,标记为"过时候选"。

## 用户故事

1. 作为项目长期维护者,我担心 6 个月前的 memory 可能已经过时(比如 memory 说"auth 在 authController.js",但代码已重构到 `auth/handler.ts`),希望 Station 主动标记。
2. 作为不想盲目信任 memory 的用户,希望每条 memory 卡片有"信心度"或"验证状态",告诉我"这条是 3 天前验证过的"或"这条引用的文件已不存在"。
3. 作为希望清理知识库的用户,希望能批量操作过时 memory(归档 / 删除 / 重新生成),不要让死 memory 污染 Claude 的判断。

## 核心价值

F06 沉淀知识,F24 检索知识,但随着代码演进,旧知识会失准。"失准但仍被 Claude 读到"比"没这条 memory"更糟 —— 它会误导。F25 让 memory 有"保质期"概念,维持知识资产的质量。没这个:memory 越积越多,但准确性悄悄下滑,直到某天 Claude 基于错误前提做决策。

## 交互流程

1. DriftScanner 每周跑一次(可配):
   - 读所有 memory 文件
   - 对每条 memory,调 Haiku 提取结构化"断言"(如:`{type: "file_path", path: "src/auth.ts"}` / `{type: "dependency_version", name: "fastify", version: "4.x"}`)
   - 本地验证每个断言:
     - file_path:`fs.existsSync`
     - dependency_version:读 `package.json`
     - behavior_assertion:无法本地验证,标记"需人工复查"
2. 验证结果写入 `memory_drift_reports` 表(`memory_id, assertions, verified_at, drift_score`)
3. 前端在 F24 memory 页每条卡片显示"状态"徽标:
   - ✅ verified(最近验证通过)
   - ⚠️ drifted(部分断言失败)
   - ❓ unverifiable(无法自动验证)
   - ⏰ stale(超过验证期)
4. **用户操作**:对 drifted memory → "重新生成"(触发 F06 对原任务重新抽取) / "手动更新" / "归档"
5. **失败降级**:
   - Haiku 不可达:跳过断言提取,memory 保持原状态
   - fs 读取失败:标记"无法验证"

## 数据与依赖

- **新表**:`memory_drift_reports(id, memory_id, assertions JSON, verified_at, drift_score REAL, status)`
- **新字段**:memory 文件前言加 `last_verified_at` 和 `drift_score`(写入 memory-managed 块,可手动清除)
- **新 API**:
  - `GET /api/memories/:id/drift`
  - `POST /api/memories/:id/reverify`
  - `POST /api/memories/:id/archive`
- **复用**:F06 / F24 基础设施
- **WS 事件**:`memory:drifted`
- **外部服务**:Haiku(可选,降级为不做断言提取)

## 原则自检

- **对齐真实源** ✅ 代码库是真源,memory 是派生陈述;漂移检测只是对齐两者
- **Unix + 本地优先** ✅ 本地文件读取 + SQL,无外部服务
- **默认安全 + 透明操作** ✅ 仅标记,永不自动删除 memory;用户决策每条后续操作
- **优雅降级** ✅ LLM / fs 失败都有明确降级
- **Worker Spawn 不动摇** ✅ 后台周期任务,与 Worker 无交互

## 开放问题

1. **断言粒度** — file_path / version 好验证,但"这个 bug 的根因是..."这类语义断言无法自动验证;如何分类处理?建议只做可验证断言的漂移检测,语义断言标"需人工"。
2. **漂移阈值** — 多少断言失败就标 "drifted"?建议比例化(> 30%)。
3. **批量归档** — 用户选中 20 条 drifted memory 一键归档,是否移动到 `memories-archive/` 子目录?建议是,保留原文件不删除。
4. **重新生成的来源** — 原任务可能已被归档清理,source_task_id 失效。建议允许用户指定"基于某新任务重新生成"。
5. **验证期默认值** — 7 天 / 30 天?建议默认 30 天,Settings 可配。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | memory 规模变大后几乎必须的质量管理工具 |
| 落地难度 | 4 | 断言提取 prompt 设计 + 多种验证逻辑实现,复杂度中高 |
| 风险 | 3 | 断言提取错误导致误标"漂移",可能让用户错误归档有效 memory;靠"只标不删"兜底 |
| 可降级性 | 4 | 关闭扫描后 memory 仍可用,只是没有漂移提示 |
| 自我进化属性 | 5 | 知识库的"自我代谢"是产品长期健康的关键 |
