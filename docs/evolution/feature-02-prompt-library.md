# Feature 02 — prompt-library

把高频成功 prompt 抽为可命名模板,一键复用;Station 自动推荐命名候选。

## 用户故事

1. 作为反复给 Station 发"帮我看下 `{project}` 最近的 CI 失败原因"的用户,我想把这个 prompt 存为模板 `ci-triage`,下次邮件写 `@ci-triage project=cc-station` 自动展开。
2. 作为邮件和 UI 混用的用户,我希望模板在两端都能用:UI 侧"新建任务"按钮旁有模板下拉,邮件侧支持 `@<template>` 语法。
3. 作为不想花时间挑模板的用户,我希望 Station 自动把"近 30 天用过 ≥3 次 + 任务都 done"的 prompt 推荐给我命名。

## 核心价值

没有这个,用户把优秀 prompt 散落在各处(邮件草稿 / 笔记 / 剪贴板),复用全靠记忆,也无法沉淀"什么写法真管用"。模板库是"Station 从你的使用里提炼最佳实践"的第一个真实闭环。

## 交互流程

1. 新页面 `/library`,列出用户保存的模板(名称 / 模板体 / 参数占位 / 用过次数 / 成功率)。
2. 模板体支持 `{{var}}` 占位,例:`帮我看下 {{project}} 最近的 CI 失败原因`。
3. **创建路径**:
   - 手动 — 任务详情页"保存为模板"按钮,自动提取当前 prompt + 可编辑占位。
   - 自动推荐 — Station 扫近 30 天 done 任务,找相似 prompt 簇(朴素 3-gram 或 embedding),≥3 次的在 `/library` 顶部提示"是否命名?"。
4. **使用路径**:
   - UI 侧 — 新建任务选模板,Vue 端填占位参数再提交。
   - 邮件侧 — 正文形如 `@ci-triage project=cc-station`,IMAPPoller 在 LLM 分类前预处理,展开占位;Audit Log 记录展开前后的完整 prompt。
5. **失败降级**:模板引用不到(已删 / 参数缺失) → 退回原文本走正常 LLM 分类,并回一条邮件说明未展开。

## 数据与依赖

- **新表**:`prompt_templates(id, name, body, params JSON, created_at, used_count, success_count)`
- **新 API**:`GET/POST/PATCH/DELETE /api/templates`、`POST /api/templates/suggest`
- **复用**:`tasks` 表做使用统计;IMAPPoller 增一层预处理钩子
- **WS 事件**:`template:suggested`(可选,用于推荐浮层)
- **外部服务**:自动推荐若选 Haiku 聚类则依赖 LLM,否则纯本地

## 原则自检

- **对齐真实源** ✅ 模板是对 prompt 的命名化,不替代任务/项目的真理源
- **Unix + 本地优先** ✅ 新增 SQLite 表,无外部依赖
- **默认安全 + 透明操作** ✅ 邮件侧 `@<template>` 展开在分类前发生;Audit Log 可看到展开后的完整 prompt
- **优雅降级** ✅ 模板缺失/解析失败都退回原文,邮件链路不中断
- **Worker Spawn 不动摇** ✅ 只在 prompt 构造阶段展开,Worker 看到的是展开后的字符串

## 开放问题

1. 自动推荐用 **Haiku 聚类** 还是 **本地 3-gram 相似度**?前者准但引入凭据依赖;后者弱但零成本。
2. 是否支持**链式模板**(`@A` 展开后再 `@B`)?有用但要防递归,需加深度上限。
3. 邮件语法 `@name` 会不会误伤正常 email 地址?是否改成 `/name` 或 `::name::` 更安全?
4. 模板是否区分**个人私有 / 项目专属**?后者要不要和项目级 `.claude/` 联动?
5. 成功率统计的"成功"定义是 `exit=0` 还是"有 `[SHOT:]` 或有邮件回复接受"?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 高频用户几周就会形成 10+ 模板;从"记得我怎么用得好"切入 |
| 落地难度 | 3 | 模板解析 + 推荐算法 + 双端接入都不大,但 email 语法冲突风险需小心 |
| 风险 | 2 | 主要风险是模板误展开污染 prompt,靠 Audit Log 兜底 |
| 可降级性 | 5 | 删光 `prompt_templates` 表即完全失效,对其它模块零影响 |
| 自我进化属性 | 5 | 真正的"从使用中学习"闭环,推荐机制本身是产品自我进化样板 |
