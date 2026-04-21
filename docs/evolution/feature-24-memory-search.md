# Feature 24 — memory-search

在 F06 project-memory-extractor 生成的 memories 基础上,提供全文检索 + 按标签/时间筛选,让"已沉淀的知识"真正可查。

## 用户故事

1. 作为积累了 50+ memory 的项目维护者,希望用关键词快速搜"之前遇到 CSRF 问题时怎么解决的",而不是翻 memories 目录。
2. 作为跨项目的开发者,希望在全局 `/memories` 页检索所有项目的 memory(只读模式,不破坏项目边界)。
3. 作为希望"Claude 新任务自动引用相关 memory"的用户,希望 Station 在创建任务时基于 prompt 关键词自动推荐"相关历史 memory",让 Claude 不用重新发现。

## 核心价值

F06 负责"沉淀",F24 负责"检索"。只有能被快速找到的知识才有价值 —— 否则 memories 只是磁盘上的死档案。有了 F24,用户才能真正依赖 memory 做"别重复踩坑",而 Claude 新任务也能自动复用,形成"经验复利"闭环。没这个:F06 沉淀的东西只能靠记忆力找到。

## 交互流程

1. 后端新增 MemoryIndexer:
   - 启动时扫描所有 `<project>/.claude/memories/` 目录的 .md 文件,建立 SQLite FTS5 虚拟表
   - 文件变动时(文件系统 watch 或周期扫)增量更新
2. 前端新页 `/memories`:
   - 搜索框(FTS5 查询)
   - 筛选:项目 / 时间范围 / 标签
   - 结果卡片:标题 / 摘要 / 高亮关键词 / 点开看原文
3. **任务创建时的推荐**(可选子功能):
   - 新建任务 UI 填 prompt 过程中,每 2 秒基于 prompt 关键词查 FTS5
   - 在侧栏显示"可能相关的 memory"(最多 3 条),用户可点"附加到 prompt"
4. **跨项目检索开关** — 默认仅当前项目;用户可切"全局"但需二次确认(意识到项目边界被跨越)
5. **失败降级**:
   - FTS5 不可用(SQLite 版本低)→ LIKE 查询退化
   - 文件系统 watch 失败 → 周期扫描兜底
   - memory 文件格式不规范 → 跳过并在 audit_log 标注

## 数据与依赖

- **新表**:`memory_index(虚拟表,FTS5)` + `memory_files_meta(path, project_id, last_indexed_at, hash)`
- **新 API**:
  - `GET /api/memories/search?q=&projectId=&globalScope=`
  - `GET /api/memories/suggest?prompt=` — 基于 prompt 的推荐
  - `POST /api/memories/reindex` — 手动重建索引
- **复用**:F06 的 memory 文件写入;`projects.path`
- **WS 事件**:`memory:indexed`(新 memory 被索引后推送)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 真源是项目下的 .md 文件;索引是派生物,删掉重建即可
- **Unix + 本地优先** ✅ SQLite FTS5,无外部搜索引擎
- **默认安全 + 透明操作** ✅ 跨项目检索需二次确认;推荐只展示不自动注入 prompt
- **优雅降级** ✅ FTS5 失败退 LIKE;watch 失败退周期扫
- **Worker Spawn 不动摇** ✅ 索引是 Station 内部异步任务,与 Worker 池无交互

## 开放问题

1. **索引更新延迟** — watch 失败时周期扫描默认多久?5 分钟能感知但可能造成开销;建议按项目 memory 数量自适应。
2. **推荐触发密度** — 创建任务时每 2 秒查询一次是否过于频繁?建议节流 800ms debounce。
3. **推荐相关性** — 纯 FTS5 可能不够,是否引入 embedding 相似度?会引入新依赖(embedding 模型),建议 v1 FTS5 为主,v2 评估。
4. **全局检索的隐私含义** — 用户公司机密 memory 跨项目查询可能违反信息隔离;是否允许用户把某些项目标记"不参与全局检索"?
5. **memory 格式标准** — 是否要求 F06 生成的 memory 遵循特定 front-matter 以便检索?建议对齐 `auto memory` 的 frontmatter 规范。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | memory 积累到一定规模后,检索能力是"有无价值"的关键分水岭 |
| 落地难度 | 3 | FTS5 基础功能简单;推荐侧相关性调优有工作量 |
| 风险 | 2 | 索引不一致可能误查;靠"立即手动重建"兜底 |
| 可降级性 | 5 | 关闭检索页不影响 memory 文件本身 |
| 自我进化属性 | 4 | 搜索是经验复利闭环的关键一环 |
