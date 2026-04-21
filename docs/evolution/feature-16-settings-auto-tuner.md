# Feature 16 — settings-auto-tuner

基于 F15 行为画像 + F14 诊断反馈,自动提出 Settings 参数调整建议(如 Worker 槽位上限 / digest 时段 / stuck 阈值);只建议不自动应用。

## 用户故事

1. 作为用户,我 Settings 里 `stuck_task_threshold` 是默认 5 分钟,但我项目里多数任务要 12 分钟才有首次输出,天天被误报;希望 Station 观察 2 周后建议"将阈值改为 15 分钟"。
2. 作为不懂参数含义的用户,希望所有调优建议附带"为什么"——基于哪些观察数据、改了会怎样。
3. 作为小心党,我要求所有建议**进入"待审清单"**,我逐条点"应用"才生效,且"一键撤销"回原值。

## 核心价值

Station 有 20+ 可配参数,但默认值对每个用户未必合适。用户自己调有两个障碍:不知道该调什么、不知道调多少合适。F16 把"静态 Settings"变成"随用户演化的配置",让产品实际上越用越顺手。没这个:参数要么永远不动(体验劣化),要么频繁手动调(负担)。

## 交互流程

1. TuningAdvisor 每天凌晨跑一次:
   - 拉近 14 天数据(任务/诊断/行为画像)
   - 对每个可调参数运行规则(详见下),生成建议 `{key, current_value, suggested_value, rationale, confidence, evidence_count}`
   - confidence < 0.6 或 evidence_count < 20 → 不生成建议
2. 建议写入 `settings_tuning_advice` 表
3. Settings 页顶部新区块"调优建议"列表,每条含:
   - 参数名 / 当前值 → 建议值
   - 理由(如"近 14 天内 73% 任务首次输出时间 > 8 分钟,当前 5 分钟阈值导致 23 次误报")
   - 按钮:应用 / 忽略 / 询问后应用
4. **规则范例**:
   - `pulse.stall_threshold`:基于任务首次输出耗时 P75
   - `digest_mode.window`:基于用户空闲时段(F15 画像)
   - `worker_slots.hard_cap`:基于系统负载 P95 + adaptive 回退频次
5. **失败降级**:
   - 数据样本不足 → 无建议生成,UI 显示"样本积累中"
   - 画像不可用 → 只生成不依赖画像的建议

## 数据与依赖

- **新表**:`settings_tuning_advice(id, setting_key, current_value, suggested_value, rationale_md, evidence JSON, confidence REAL, status ENUM[pending|applied|dismissed], created_at, decided_at)`
- **新 API**:
  - `GET /api/settings/tuning-advice?status=pending`
  - `POST /api/settings/tuning-advice/:id/apply`
  - `POST /api/settings/tuning-advice/:id/dismiss`
  - `POST /api/settings/tuning-advice/:id/revert` — 应用后回滚
- **复用**:F01 / F15 / F14 的数据源;`settings` 表
- **WS 事件**:`tuning_advice:new`(有新建议时刷新徽章)
- **外部服务**:无(纯规则,无 LLM)

## 原则自检

- **对齐真实源** ✅ `settings` 表仍是配置真源;建议只是候选,应用才写入
- **Unix + 本地优先** ✅ 规则引擎 Node 内实现;零外部服务
- **默认安全 + 透明操作** ✅ 绝不自动应用;理由透明;audit_log 记录应用/撤销
- **优雅降级** ✅ 样本不足无建议;规则失败不影响主流程
- **Worker Spawn 不动摇** ✅ 调的是 Settings,不触碰调度核心

## 开放问题

1. **规则集可扩展性** — 初期硬编码 5-10 条规则够用,但长期是否该让规则可插拔(JSON/JS 定义)?可插拔会大幅增加复杂度,建议 v1 硬编码 + v2 再评估。
2. **应用后的 AB 对比** — 用户应用建议后,Station 是否自动跟踪"这个修改是否改善了指标"?可以做但会引入统计复杂度(对照组从哪来)。
3. **敏感参数防护** — 某些参数(如 worker_slots hard_cap 上限)调错影响大,是否引入"调优仅可在安全范围内操作"的硬限制?
4. **冲突处理** — F16 建议 A,用户手改成 B,下次 F16 还是建议 A?需要"已拒绝规则"列表避免骚扰。
5. **规则置信度校准** — confidence 怎么算?建议基于"样本量 + 方差"朴素公式,不上机器学习。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 对参数敏感的用户很有用;粗用用户可能一直忽略 |
| 落地难度 | 3 | 规则引擎 + UI + 回滚机制,工程量中等 |
| 风险 | 2 | 误导性建议可能让用户错调参数;靠"应用前审阅 + 可撤销"兜底 |
| 可降级性 | 5 | 整个功能关闭后 Settings 完全回归当前静态行为 |
| 自我进化属性 | 5 | "配置随用户演化"是产品自我进化的核心形态 |
