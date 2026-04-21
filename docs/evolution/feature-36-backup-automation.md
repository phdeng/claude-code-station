# Feature 36 — backup-automation

定时把 `~/.claude/station/` 备份到用户指定本地路径(建议外挂磁盘 / NAS 挂载点),支持增量;不涉及云。

## 用户故事

1. 作为依赖 Station 工作的用户,我的 `station.db` 出事会丢几个月数据;希望配置"每天 02:00 备份到 /Volumes/External/station-backup/"。
2. 作为出差用户,希望 Station 能手动"备份到 U 盘",插入后自动执行。
3. 作为关心备份完整性的用户,每次备份后希望校验 `sha256`,出问题自动通知。

## 核心价值

Station 所有数据落本机 `~/.claude/station/`,单点故障。PRD 没有备份机制,用户只能靠 OS 备份(Time Machine / rsnapshot)兜底,手动性强。F36 让备份成为 Station 一等功能 — 不取代 OS 备份,而是"我自己也管一份"。没这个:数据安全依赖用户个人习惯,参差不齐。

## 交互流程

1. Settings 新页"备份":
   - 启用/禁用
   - 备份目标路径(文件夹选择)
   - 时间表:daily / weekly / 自定义 cron
   - 保留数量:最近 7 / 14 / 30 份(轮转删除老的)
2. BackupRunner 按时间表执行:
   - SQLite 用 `.backup` 命令(而非文件拷贝,保证一致性)
   - 所有附件 / screenshots / memory 文件 rsync-like 增量拷贝
   - 打 metadata.json:`{version, created_at, station_version, source_size, sha256}`
3. **校验**:备份完算 sha256 存 metadata;下次备份前先校验上次完整性
4. **恢复流程**(手动,UI 给引导):
   - 停 Station 后端
   - 从备份路径拷贝文件替换 `~/.claude/station/`
   - 启动 Station
   - 文档给详细步骤;UI 不执行自动恢复(危险)
5. **失败降级**:
   - 目标路径不存在 / 无写权限:WS 推错误 + 审计,不尝试创建
   - SHA 校验失败:保留损坏备份 + 新备份并存,不覆盖

## 数据与依赖

- **新表**:`backup_runs(id, started_at, finished_at, target_path, size_bytes, sha256, status, error_msg)`
- **Settings 字段**:`backup.enabled / target_path / schedule / retention_count`
- **新 API**:
  - `POST /api/backup/run-now`
  - `GET /api/backup/runs`
  - `POST /api/backup/verify/:id`
- **复用**:整个 `~/.claude/station/` 文件夹
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 备份是真源的快照;恢复就是回到那个时点的真源
- **Unix + 本地优先** ✅ 本地路径(含 NAS 挂载点);不上云;用户可选 Syncthing/rsync 二次同步自行决定
- **默认安全 + 透明操作** ✅ 默认关(用户主动启);恢复全手动;每次备份 audit
- **优雅降级** ✅ 目标不可写 / 校验失败都有明确处理
- **Worker Spawn 不动摇** ✅ 备份凌晨跑,不影响 Worker

## 开放问题

1. **备份时 Station 是否需要暂停** — SQLite `.backup` 可在线执行;但附件拷贝可能竞争。建议用 SQLite.backup API + rsync(-u 只拷新文件)组合。
2. **增量还是全量** — 全量简单可靠但慢;增量复杂但快。建议 v1 纯全量(SQLite backup + 附件文件夹 rsync -u),v2 考虑增量。
3. **压缩** — 备份目标是否压缩?如果目标盘富余,不压缩恢复快。建议默认不压缩,可选。
4. **加密备份** — 备份到外挂盘,盘丢了怎么办?建议可选 GPG 加密(需用户提供 passphrase),但默认不加密以便恢复简单。
5. **目标路径不可用时的行为** — U 盘没插时备份怎么办?建议跳过并 audit,不算失败;或"等 N 小时后再试"。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 长期用户刚需;一次灾难就是价值全部体现 |
| 落地难度 | 2 | SQLite backup 成熟;rsync 逻辑 Node 可简单实现 |
| 风险 | 2 | 备份失败不影响主流程;恢复手动所以可控 |
| 可降级性 | 5 | 关闭后无影响;已备份文件可保留 |
| 自我进化属性 | 1 | 基础设施;不是学习型 |
