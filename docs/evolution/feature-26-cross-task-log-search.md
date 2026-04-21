# Feature 26 — cross-task-log-search

跨任务的日志全文搜索(SQLite FTS5),让"我记得之前某个任务见过这个错误"从主观搜索变成秒级命中。

## 用户故事

1. 作为刚遇到 `ERR_MODULE_NOT_FOUND` 报错的用户,想查"Station 里所有历史任务 stderr 含这字符串的",5 秒内找到之前怎么解决的。
2. 作为不想每次复刻同样搜索的用户,希望能保存常用查询(如"所有 CI 失败含 OOM 的")为收藏。
3. 作为在乎性能的用户,希望搜索不拖垮主库 —— 大任务 stderr 可能上 MB,总索引可能几 GB,需要可控存储。

## 核心价值

task_logs 是最丰富的"历史经验库",但现状是只能在单任务详情页看。"我之前见过这个" 的直觉无法转化为具体答案。F26 让这种直觉变成数据查询。没这个:用户要么凭记忆翻,要么就重新让 Claude 解决一次(昂贵)。

## 交互流程

1. 后端 TaskLogIndexer:
   - 任务完成后异步为 task_logs 建 FTS5 索引(全文 + 任务元数据)
   - 老任务启动时批量建索引(可在 Settings 里控制)
2. 前端 `/logs/search` 页:
   - 搜索框:支持 FTS5 语法(AND / OR / NEAR / phrase)
   - 筛选:项目 / 时间 / 任务状态 / stream(stdout/stderr)
   - 结果列表:高亮片段 + 任务链接 + 上下文行(前 3 后 3)
3. **保存查询**:用户可把查询命名保存到 `saved_log_queries` 表,顶部快捷栏
4. **失败降级**:
   - FTS5 不支持 → 降级为 LIKE,标注"慢查询,仅限最近 30 天"
   - 索引空间超配额 → 提醒用户清理老任务 logs
5. **索引大小控制**:Settings 设"索引保留期"(默认 90 天),超出的 logs 不再索引(不影响原数据)

## 数据与依赖

- **新表**:
  - `task_logs_fts`(FTS5 虚拟表)
  - `saved_log_queries(id, name, query, filters JSON, created_at, last_run_at)`
- **新 API**:
  - `GET /api/logs/search?q=&projectId=&since=&stream=`
  - `GET /api/logs/saved-queries`
  - `POST /api/logs/saved-queries`
- **复用**:`task_logs`、`tasks`
- **WS 事件**:无(搜索是拉取)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ FTS5 索引是派生物,源仍是 task_logs
- **Unix + 本地优先** ✅ SQLite 内置能力,无外部索引服务
- **默认安全 + 透明操作** ✅ 搜索只读;保存查询明确为用户主动动作
- **优雅降级** ✅ FTS5 不支持可退 LIKE;索引空间超限有清理提示
- **Worker Spawn 不动摇** ✅ 索引是任务后事件,与调度无关

## 开放问题

1. **索引大小上限** — 大型项目的 task_logs 可能爆炸式增长。是否基于 SQLite `page_count` 报警?默认 500MB / 2GB 上限?
2. **历史任务回填** — 开启功能时是否自动索引过去所有任务?会有一次性 CPU 高峰。建议后台慢速回填。
3. **FTS5 中文分词** — 默认 unicode61 对中文表现一般,是否启用 `simple` 加自定义分词?建议保持 unicode61,因为大多 error 信息是英文。
4. **WAL 干扰** — 写索引可能与主库事务竞争,需调 WAL 模式;better-sqlite3 默认 WAL,应该 OK 但需压测。
5. **隐私** — 用户希望清除某任务的 log 后,索引是否同步清除?需要联动 data-retention-policy(F35)。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 对重度用户是"找东西快 10 倍"的体验跃升 |
| 落地难度 | 2 | FTS5 用法成熟,主要工作量在前端搜索 UI |
| 风险 | 2 | 索引空间管理不当可能撑爆 DB;需配额机制 |
| 可降级性 | 5 | 关闭索引后搜索页仍可 LIKE 降级工作 |
| 自我进化属性 | 3 | 不是学习型;但搜索行为本身可喂给 F17 理解用户兴趣 |
