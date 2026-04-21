# Feature 17 — llm-feedback-loop

统一所有 LLM(Haiku)建议的"用户反馈"(accept/reject/modify),反哺到后续 prompt 设计、降低重复错误;是 F02/F03/F06/F14 等"建议型功能"的共享记账本。

## 用户故事

1. 作为反复收到 F03 claude-md 建议但总觉得"太啰嗦"的用户,希望我每次拒绝后系统能记住"我偏好简洁",下次建议自动更短。
2. 作为多功能用户,我已经给 F03 反馈过"别用祈使句",希望这个偏好**跨功能生效**(F06 memory extractor 也会收到同样约束)。
3. 作为对"LLM 学习我"有戒心的用户,我要求能看到"Station 当前对我的了解是什么"、能一键重置、能按功能禁用学习。

## 核心价值

当前 Station 里每个 LLM 功能各自为政,用户反馈是孤立的:F03 知道的事 F06 不知道,F14 也要重新犯同样错误。F17 把反馈抽为共享基础设施,让所有 LLM 功能复利式改善。没这个:每加一个 LLM 功能,用户就要重新"教一遍"。

## 交互流程

1. **反馈采集点**(增量接入):
   - F03 patch suggestion:accept / reject / edit-before-apply
   - F06 memory draft:accept / reject + 可选备注原因
   - F14 diagnosis:useful / useless / partial
   - 用户编辑 LLM 输出后再应用 → 对比 diff 作为隐式反馈信号
2. FeedbackCollector 把所有反馈归一化存 `llm_feedback_records` 表:
   - `feature_source`, `original_output`, `user_action`, `user_edit_diff`, `tags`(如 "too_verbose" / "wrong_tone")
3. **偏好派生**(PreferenceExtractor 每天跑一次):
   - 对 reject / edit 频次高的维度,Haiku 跑一次元分析,输出结构化偏好 `{dimension: "tone", value: "terse"}`
   - 偏好入 `llm_preferences` 表
4. **偏好消费**:所有 LLM 功能在调用 Haiku 前,把 `llm_preferences` 注入 system prompt,形如"用户偏好简洁;避免祈使句;…"
5. **用户可见性**:Settings 新页"LLM 记忆"展示所有偏好 + 采集数据量;一键"重置所有"或按功能禁用
6. **失败降级**:
   - 偏好提取失败 → 直接用默认 system prompt,所有功能正常工作
   - 反馈数据损坏 → 清空偏好,重新积累

## 数据与依赖

- **新表**:
  - `llm_feedback_records(id, feature_source, task_id NULL, original_output TEXT, user_action, user_edit_diff TEXT NULL, tags JSON, created_at)`
  - `llm_preferences(id, dimension, value, confidence, derived_from_count, updated_at)`
- **新 API**:
  - `POST /api/llm/feedback` — 所有 LLM 功能共用的反馈入口
  - `GET /api/llm/preferences`
  - `DELETE /api/llm/preferences` / `DELETE /api/llm/preferences/:dimension`
- **WS 事件**:`llm_preference:updated`
- **复用**:`anthropicClient` 的 prompt 构造器
- **外部服务**:Haiku(偏好派生,可关)

## 原则自检

- **对齐真实源** ✅ 反馈是原始记录,偏好是派生物;用户可随时查看两者并清空
- **Unix + 本地优先** ✅ 数据在 SQLite,偏好派生本地 LLM 调用
- **默认安全 + 透明操作** ✅ "LLM 记忆"页完全透明展示;可按功能禁用学习;重置彻底
- **优雅降级** ✅ 偏好提取失败不影响任何 LLM 功能本身
- **Worker Spawn 不动摇** ✅ 纯 prompt 构造阶段注入,不触碰 Worker

## 开放问题

1. **偏好粒度** — 全局偏好 vs 项目级偏好?用户在 `project-a` 要啰嗦在 `project-b` 要简洁。建议 v1 只做全局,v2 可分项目。
2. **隐式反馈权重** — "编辑后应用"是隐式反馈,信号强度如何?建议只计入数据但不直接驱动偏好变化,避免误判。
3. **偏好冲突** — 同时学到"简洁"和"详尽解释"怎么办?建议记录置信度,由 PreferenceExtractor 解决冲突。
4. **Prompt 膨胀** — 偏好注入会让 system prompt 越来越长,Haiku 响应变慢。需要"只注入 confidence > 阈值"策略。
5. **跨用户分享** — 多用户场景(PRD 暂不支持)下偏好是否混合?目前单用户,暂不必考虑。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 单独使用价值中等;作为多个 LLM 功能共享基础设施价值大 |
| 落地难度 | 4 | 反馈采集 UI + 偏好派生 + prompt 注入 + 回滚都要做;与多个功能耦合 |
| 风险 | 3 | 偏好固化错误认知的风险;靠"可查可重置可按功能禁用"兜底 |
| 可降级性 | 5 | 整体关闭后各 LLM 功能完全回归无记忆状态 |
| 自我进化属性 | 5 | Station"越用越懂你"的核心闭环,学习是产品自我进化的实质 |
