# Feature 35 — data-retention-policy

用户可定义数据保留策略(按类型 × 时间),自动归档/删除老数据,防 Station DB 无限膨胀。

## 用户故事

1. 作为用 Station 半年的用户,我发现 `station.db` 已经 4GB,多数是老任务的 task_logs;希望配置"task_logs 保留 90 天,超过归档成压缩文件"。
2. 作为隐私敏感用户,希望"邮件 30 天后自动删除","审计日志永久保留"这类按类型差异化策略。
3. 作为希望可逆的用户,希望"归档"而非"删除"—— 数据压缩到 `~/.claude/station/archive/` 可随时恢复;真删除需要我额外确认。

## 核心价值

SQLite 单文件无限增长会侵害性能(FTS5 / 聚合查询变慢)、占满磁盘、备份难。当前 PRD 无归档策略,是潜在爆雷点。F35 提供正面解决。没这个:用户要么手动 DB 清理(危险),要么任由膨胀(性能崩)。

## 交互流程

1. Settings 新页"数据保留":
   - 每类数据可配:
     - `tasks` / `task_logs` / `task_events` / `turns` / `screenshots` / `emails` / `audit_log`
   - 每类策略:保留期(天) × 过期行为(归档 / 删除 / 永不)
   - 默认:tasks永不 / task_logs 90天归档 / screenshots 60天归档 / emails 30天归档 / audit_log 永不
2. RetentionRunner 每天凌晨跑:
   - 按策略扫描过期行
   - 归档:`sqlite3_vacuum` 或 export 为 `archive/<year>-<month>.jsonl.zst`,再从主 DB 删
   - 删除:直接 DELETE,之后 VACUUM
3. **恢复**:UI "归档管理"页列出所有归档文件,"恢复"按钮 → 解压并重新 insert
4. **失败降级**:
   - 归档写磁盘失败:跳过本次,保留原数据,记录 audit
   - 策略配错(如 0 天):UI 拒绝保存
5. **不自动删除的兜底**:删除模式默认关,强制用户显式勾选 + 二次确认

## 数据与依赖

- **新表**:`retention_runs(id, run_at, affected_rows_json, archive_files_json, status)`
- **Settings 字段**:`retention_policies`(JSON 数组)
- **新 API**:
  - `GET /api/retention/policies`
  - `PATCH /api/retention/policies`
  - `POST /api/retention/run-now`
  - `GET /api/retention/archives`
  - `POST /api/retention/archives/:name/restore`
- **复用**:所有相关表;文件系统 `~/.claude/station/archive/`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 归档文件是冷存真源;主 DB 是热存;两者都保留完整数据
- **Unix + 本地优先** ✅ 本机文件归档,zstd 压缩;不上云
- **默认安全 + 透明操作** ✅ 删除默认关;归档可逆;每次运行有审计报告
- **优雅降级** ✅ 归档磁盘失败跳过本次不破坏数据
- **Worker Spawn 不动摇** ✅ 归档凌晨跑,Worker 池此时通常空闲

## 开放问题

1. **归档格式** — JSONL + zstd 简单可读;SQLite attached DB 更精准但体积大。建议 JSONL + zstd。
2. **归档的可查询性** — 归档后能否在 F26 中搜索?建议 v1 归档后不可搜(需恢复才查),v2 支持 attach 只读归档 DB。
3. **截图归档** — `screenshots` 行归档但文件本身在磁盘,是否同步移入 archive/?建议是,形成完整冷存。
4. **VACUUM 的代价** — 4GB DB VACUUM 可能 30 秒阻塞;是否夜间窗口允许?建议可配"VACUUM 频率"(每月/每季)。
5. **与 F24 / F26 索引联动** — 索引表需要删除对应行,否则查出"幽灵"。建议归档流程把索引联动纳入。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 长期用户必需;不用会触发性能/磁盘问题 |
| 落地难度 | 3 | 策略引擎 + 归档 + VACUUM + 恢复,工程量中等 |
| 风险 | 4 | **最高风险** — 错误归档或删除会丢数据;需要多重确认与测试 |
| 可降级性 | 3 | 关闭策略新数据不动,但已归档的恢复回来可能与索引不一致 |
| 自我进化属性 | 2 | 基础设施;不直接让 Station 更聪明 |
