# Feature 19 — task-cost-tracker

按任务粒度估算 Claude API token 成本,累积项目级 / 日级开销,让用户对"AI 支出"有可见性。

## 用户故事

1. 作为自费用 Station 的独立开发者,我想知道"这个月每个项目烧了多少 API 钱",方便决定哪些项目值得继续投入。
2. 作为任务级优化者,我希望单任务详情页显示"本次花了约 $0.42",帮助我判断哪些 prompt 写法更经济。
3. 作为预算敏感的用户,希望设置月度预算上限,超过就收到警告(仅警告,不自动 kill 任务避免破坏任务完整性)。

## 核心价值

Claude API 按 token 计费,但用户对每个任务实际花多少毫无概念。长期看,这让"省钱"停留在直觉而非数据。有了逐任务成本,用户才能回答"我这个 prompt 模板是不是太啰嗦了"。没这个:用户月末看账单震惊,但不知从哪里下刀优化。

## 交互流程

1. Worker spawn claude 后,Claude CLI 的 stdout/stderr 通常会输出 token 使用统计(若不支持,从 transcript 解析)
2. CostEstimator 解析 `input_tokens` / `output_tokens` / `cache_read_tokens` / `cache_write_tokens`,按模型单价表(内置常数,可 Settings 覆盖)计算美元成本
3. 成本写入 `tasks.estimated_cost_usd` 字段(新增)
4. **展示**:
   - 任务详情:"估算成本 $0.42"(含 token 明细 tooltip)
   - 项目详情:本月/本周累计 + 趋势折线
   - Dashboard 顶部:本月全局总支出 + 距预算还剩多少
5. **预算警告**:
   - Settings 设月预算 $,超 80% → WS 推通知,超 100% → 邮件警告
   - **不 block 任务提交**,只警告
6. **失败降级**:
   - Claude CLI 不输出 token 统计 → 按 prompt 字符数 × 固定比例估算,UI 标"粗略估算"
   - 单价表过时(Anthropic 调价)→ Settings 可手动覆盖

## 数据与依赖

- **新字段**:`tasks.estimated_cost_usd REAL`、`tasks.token_usage_json`
- **新表**:`cost_budgets(id, period ENUM[monthly|weekly], limit_usd, alert_at_80_pct BOOL, current_period_start)`
- **新 API**:
  - `GET /api/cost/summary?granularity=day|week|month&projectId=`
  - `GET /api/cost/budgets`
  - `PATCH /api/cost/budgets/:id`
- **WS 事件**:`budget:warning`(超 80% / 100%)
- **复用**:`tasks`、`spawnClaude` infra
- **外部服务**:无(单价表本地)

## 原则自检

- **对齐真实源** ✅ 真源是 Claude API 实际账单;Station 只做估算,明确标注 "估算"
- **Unix + 本地优先** ✅ 纯本地计算,无外部成本查询服务
- **默认安全 + 透明操作** ✅ 预算警告不阻断任务(避免破坏 Worker Spawn);单价表透明可改
- **优雅降级** ✅ Token 数据不可用时退化为字符数估算 + 明确标注粗略
- **Worker Spawn 不动摇** ✅ 成本计算完全事后,与调度无关

## 开放问题

1. **单价表维护** — Anthropic 会调价,内置的表过时风险。是否保留自动从官方页抓取的功能?自动抓取违反"无外部依赖"(每次启动联网)。建议手动更新 + UI 给清晰"上次更新"时间戳。
2. **估算精度下限** — 粗略估算误差可能大(±30%)。是否不如直接不展示成本而提示"启用 token 采集"?
3. **缓存命中奖励** — Prompt caching 让重复 prompt 成本骤降,成本统计应体现这点(cache_read 单价低很多)。
4. **跨模型支持** — 未来用户可能混用 Opus/Sonnet/Haiku,单价表要能多模型并存。
5. **成本视角与任务重要度关联** — 是否在 Insights 里展示"高成本但失败率高"的任务类型,辅助优化?建议 v2。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 自费用户的刚需;公司用户也关心部门级开销 |
| 落地难度 | 2 | 解析 + 数学 + UI,核心不难;难点在 token 信号的稳定采集 |
| 风险 | 1 | 全部事后统计,无副作用;只展示不 block |
| 可降级性 | 5 | 关闭后不影响任何功能,字段保留无副作用 |
| 自我进化属性 | 2 | 本身不让 Station 更聪明,但成本数据可反哺 Insights(F01)与 Prompt 优化 |
