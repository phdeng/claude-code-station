# Feature 18 — skill-heatmap

统计项目级 Skill 的实际调用频次,识别"装了但从没用"的 Skill,辅助用户做减法,也反过来推荐"这个项目缺的 Skill"。

## 用户故事

1. 作为给每个项目装了 5+ Skill 的用户,我想看看哪些 Skill 真的被 Claude 调用了、哪些一次没用过;删掉冗余 Skill 让每次 spawn 更快。
2. 作为新接手项目的用户,希望看到"你同类型项目里常用 Skill 是 X / Y / Z",作为启动参考。
3. 作为给项目加自定义 Skill 的开发者,我想看某个 Skill 的 adoption curve —— 是被广泛采纳还是只有我自己用一两次就忘。

## 核心价值

Skill 机制鼓励用户定制,但没有反馈回路判断哪些 Skill 真的在发挥价值。结果:项目里 Skill 越积越多,每次 spawn claude 加载时间变长,但很多从未触发。本功能把"Skill 治理"从凭感觉变成数据驱动。没这个:Skill 是"只进不出",治理成本始终在用户侧。

## 交互流程

1. **数据采集**:Hook 层(notify.js)或 task_logs 解析侧抓取"Skill invocation"事件:
   - Claude 调 Skill 时 stdout 会有标记(如 `<skill-invocation>{name}</skill-invocation>` 或类似,需对齐 Claude CLI 实际输出)
   - 解析后写入 `skill_invocations(project_id, skill_name, task_id, invoked_at)`
2. 前端项目详情页新增"Skills"页签:
   - 列出当前项目所有 Skill(读取 `<project>/.claude/skills/`)
   - 每个 Skill 三列:近 30 天调用次数 / 调用的任务类型分布 / 上次调用时间
   - "从未调用"的 Skill 顶部徽标高亮,提供"禁用/删除"快捷操作
3. **推荐模块**(可选):
   - 对比"同类项目"(基于 Claude code 记录的项目语言/框架)的 Skill 分布,展示"你可能缺:..."
4. **失败降级**:
   - Skill 调用标记不可靠(Claude CLI 未输出) → 只能通过"任务是否使用了该 Skill 特有能力"启发式判断,准确度下降,UI 标注"仅启发式"
   - 项目没 `.claude/skills/` 目录 → 页签显示"未启用项目级 Skill"

## 数据与依赖

- **新表**:`skill_invocations(id, project_id, task_id, skill_name, invoked_at, invocation_payload JSON NULL)`
- **新 API**:
  - `GET /api/projects/:id/skills/heatmap?since=30d`
  - `GET /api/projects/:id/skills/recommendations`
  - `POST /api/projects/:id/skills/:name/disable` — 复用 ProjectIntegrationService
- **复用**:`projects`、`tasks`、ProjectIntegrationService
- **WS 事件**:`skill:invoked`(可选,实时推送)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 真源是项目 `.claude/skills/` 目录 + 实际调用事件;热度图是派生索引
- **Unix + 本地优先** ✅ 全部本地计算,无外部服务
- **默认安全 + 透明操作** ✅ 删除 Skill 需用户确认;不自动 "清理";所有操作 audit_log
- **优雅降级** ✅ 调用标记不可靠时明确告知"仅启发式";空 skill 目录无异常
- **Worker Spawn 不动摇** ✅ 采集是事后解析,不干预 spawn 过程

## 开放问题

1. **Skill 调用标记标准** — 需要先查证 Claude CLI 输出 Skill 调用的具体方式。如果 Claude 本身不暴露"刚才调用了 skill X"的信号,本功能的数据层就残缺。这是硬依赖,需 Anthropic 官方配合或逆向解析 transcript。
2. **"同类项目"推荐口径** — 按主要语言?框架?文件结构?建议基于 `project.tech_stack` 字段(需新增或派生),否则推荐不准。
3. **Skill 性能影响** — 能否衡量"加载这个 Skill 对 spawn 时间的影响"?建议 v1 不做,因为 spawn 时间测量需改 Worker 代码,侵入度高。
4. **删除 vs 禁用** — 区分"从文件系统删除"和"仅 Station 标记禁用"?后者保留文件,只在集成管理中跳过;前者物理删除。建议 v1 只做禁用,v2 加删除。
5. **跨项目 Skill 聚合** — 某 Skill 在 10 个项目装了但只 2 个有调用,是否建议全局淘汰?慎做,每个项目情境不同。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | Skill 重度用户价值高,轻度用户几乎无感 |
| 落地难度 | 3 | 数据采集依赖 Claude 输出规范,需前期验证;解析不稳定是主要工程风险 |
| 风险 | 2 | 误删 Skill 可能影响任务执行,但用户主动触发可控 |
| 可降级性 | 5 | 关闭页签即完全消失,原始 `.claude/skills/` 目录不受影响 |
| 自我进化属性 | 4 | 让"项目配置"被数据审视而非凭感觉堆叠;支撑 F16 的调参 |
