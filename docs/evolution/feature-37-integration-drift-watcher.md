# Feature 37 — integration-drift-watcher

监控所有 `_station_managed` 标记的配置文件(全局 Stop Hook / 项目 MCP / 项目 Skill)被用户或第三方工具手动修改的情况,及时告警并给予"重新同步"选项。

## 用户故事

1. 作为曾经手改过 `~/.claude/settings.json` Stop Hook 的用户,我希望 Station 下次启动时发现并问我"检测到你手改过 Hook 配置,是否保留还是恢复 Station 默认?"。
2. 作为团队项目用户,队友可能 push 了 `.mcp.json` 的改动,我 pull 后 Station 应该提示"这个项目 MCP 已被外部修改,Station 管理是否失效?"。
3. 作为对自动化有控制欲的用户,希望所有"漂移检测"决策都是提示性的,**永不自动覆盖**我的手改。

## 核心价值

Station 的"集成管理"是其价值核心之一,但一旦用户/团队绕过 Station 手改配置,`_station_managed` 幂等标记和实际配置就会漂移。结果:Station 自以为管得好,实际上管的是过期状态。F37 让 Station"知道自己不知道"。没这个:Station 的集成信息长期与现实脱节,用户信任崩塌。

## 交互流程

1. IntegrationDriftWatcher 在以下时机触发:
   - Station 启动时
   - 每次 Project Discovery 扫描(每 5 分钟)
   - 用户手动点"检查集成状态"
2. 扫描逻辑:
   - 对每个受管项目,读 `<project>/.mcp.json` / `<project>/.claude/skills/*` / 全局 `~/.claude/settings.json`
   - 比对文件中 Station 注入段落的 checksum(之前存储过)
   - 检测变化:新增 / 删除 / 修改 `_station_managed` 标记的内容
3. 发现漂移时:
   - 写入 `integration_drifts` 表
   - UI 项目详情页顶部红条:"集成配置已漂移,N 处修改"
   - 用户点开看 diff(彩色 before/after)
4. **用户处理选项**:
   - "接受修改" — Station 放弃管理该段(删除 `_station_managed` 标记,交给用户)
   - "恢复 Station 默认" — 覆盖手改回到 Station 期望状态(需 double confirm)
   - "忽略" — 不再提示,记入"已接受漂移"列表
5. **失败降级**:
   - 文件不存在 / 权限拒绝:标 `unreachable` 状态,不阻塞 Station 运行
   - checksum 存储损坏:重新计算并标记"首次检测,无基线"

## 数据与依赖

- **新表**:`integration_drifts(id, project_id NULL, managed_target TEXT, detected_at, baseline_checksum, current_checksum, diff_text, status ENUM[pending|accepted|restored|ignored])`
- **新字段**:`project_integrations` 或 settings 里存 `baseline_checksums`
- **新 API**:
  - `GET /api/integration-drifts?status=pending`
  - `POST /api/integration-drifts/:id/{accept|restore|ignore}`
  - `POST /api/integration/recheck`
- **复用**:ProjectIntegrationService
- **WS 事件**:`integration:drifted`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 文件系统是真源,Station 记的是 checksum 基线;漂移就是两者不一致
- **Unix + 本地优先** ✅ 纯本地文件 I/O
- **默认安全 + 透明操作** ✅ **永不自动覆盖**;恢复需二次确认;所有决策 audit
- **优雅降级** ✅ 权限/路径问题不阻塞
- **Worker Spawn 不动摇** ✅ 与任务执行无交互

## 开放问题

1. **checksum 粒度** — 文件整体 checksum 还是仅 Station 管理段?后者更精准但解析复杂。建议按段(用标记定界)。
2. **漂移历史保留** — 多次漂移同一文件,保留所有还是仅最新?建议保留,便于回溯。
3. **自动恢复** — 有些用户可能希望"每次启动自动恢复 Station 默认"(激进模式)。建议不提供,违反"用户优先"原则。
4. **版本升级** — Station 自身升级,`_station_managed` 内容变了,算漂移吗?需要 version-aware 对比。
5. **Skill 文件内部漂移** — Skill 是 MD 文件,内容可能被用户微调;是否把"内容一致"放宽为"关键字段一致"?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 对受管项目用户很有用;纯单机用户感知弱 |
| 落地难度 | 3 | checksum 基线维护 + diff 展示 + 恢复逻辑,工程量中等 |
| 风险 | 2 | 误报"漂移"会骚扰;但永不自动覆盖兜底,风险可控 |
| 可降级性 | 5 | 关闭后集成管理退回当前行为 |
| 自我进化属性 | 2 | 监控型,不学习;但保护了其他自动化功能的可信度 |
