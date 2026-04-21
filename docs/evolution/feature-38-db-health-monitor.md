# Feature 38 — db-health-monitor

监控 SQLite 数据库健康指标(文件大小 / WAL 大小 / 查询延迟 / 碎片率),给出"该 VACUUM"/"该归档"/"查询变慢"的诊断建议。

## 用户故事

1. 作为用了 3 个月后发现 UI 明显变慢的用户,希望 Station 能告诉我"`tasks` 表查询 P95 从 50ms 升到 400ms,建议 VACUUM 或归档"。
2. 作为对 SQLite 陌生的用户,希望健康监控用大白话说"DB 健康度 85%,这 2 项需关注"而不是原始指标。
3. 作为运维型用户,希望能看到所有指标的历史趋势,不只是当下快照。

## 核心价值

SQLite 的维护(VACUUM / 索引重建 / WAL 检查点)用户通常不知道,等性能问题出现时已累积很久。F38 让维护从"被动应急"变"主动预防"。没这个:Station 会随时间慢到不可用,用户找不到原因,最终放弃使用。

## 交互流程

1. DBHealthMonitor 每小时采样:
   - `PRAGMA page_count / page_size` → 文件大小
   - `PRAGMA wal_checkpoint` → WAL 大小 / checkpoint 状态
   - 几个代表性查询的耗时(tasks 列表 / task_logs 搜索 / audit 查询)
   - 碎片率(`PRAGMA freelist_count / page_count`)
   - 写入 `db_health_samples`(环形表,保留最近 1000 条)
2. **诊断规则**:
   - WAL > 100MB → "建议执行 checkpoint"
   - 碎片率 > 20% → "建议 VACUUM(需停写几秒)"
   - 查询 P95 > 1s → "建议索引检查或 F35 归档老数据"
3. **UI**:Settings 新页"数据库健康"
   - 卡片:当前大小 / WAL / 最近采样 / 整体健康度
   - 趋势图(文件大小 / 查询延迟)
   - 建议列表 + 一键"立即 VACUUM"(需确认)
4. **失败降级**:
   - PRAGMA 调用失败:跳过本次采样
   - VACUUM 失败(磁盘空间不足):立即告知 + 建议清理

## 数据与依赖

- **新表**:`db_health_samples(id, sampled_at, page_count, wal_size, freelist_count, query_latencies_json)`
- **新 API**:
  - `GET /api/db-health/current`
  - `GET /api/db-health/history?since=`
  - `POST /api/db-health/vacuum`
  - `POST /api/db-health/checkpoint`
- **复用**:`better-sqlite3` 的 PRAGMA 接口
- **WS 事件**:`db_health:warning`(突破某阈值时)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 采样数据是派生指标,SQLite 文件本身是真源
- **Unix + 本地优先** ✅ PRAGMA 本地调用,无外部监控服务
- **默认安全 + 透明操作** ✅ VACUUM 等破坏性操作需用户确认;诊断建议不自动执行
- **优雅降级** ✅ 采样失败跳过;建议仅提示
- **Worker Spawn 不动摇** ✅ 采样轻量,不影响 Worker

## 开放问题

1. **采样频率** — 每小时是否过于频繁?Pragma 本身快,但查询耗时采样要跑 3-5 个 query,有轻微 I/O。建议每 6 小时默认,可配。
2. **VACUUM 时机** — VACUUM 会锁写几秒到几分钟;是否只允许在 Worker 池空闲时执行?建议是。
3. **与 F35 归档的配合** — 健康监控发现"大了",建议用户启用 F35 归档;两者是否自动联动?建议不自动,诊断给提示让用户决策。
4. **告警阈值** — DB 10GB 还是 50GB 告警?建议按相对增长(每周翻倍才告警)+ 绝对(> 20GB)。
5. **查询 P95 基线** — 新装 vs 半年后基线不同;建议"与过去 7 天均值比较"的相对阈值。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 长期用户价值大,短期用户无感 |
| 落地难度 | 2 | PRAGMA 使用简单;UI 曲线图依赖 F01 的图表方案 |
| 风险 | 2 | VACUUM 误触发可能长阻塞;用户确认 + 进度条兜底 |
| 可降级性 | 5 | 关闭监控后 DB 仍正常工作,只是用户看不到健康度 |
| 自我进化属性 | 2 | 基础设施;可反哺 F16 调参建议 VACUUM 频率 |
