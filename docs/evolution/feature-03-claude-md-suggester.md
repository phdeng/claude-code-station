# Feature 03 — claude-md-suggester

从项目历史任务抽规律,生成项目级 `CLAUDE.md` 补丁建议(仅建议,不自动写)。

## 用户故事

1. 作为管着 5+ 个受管项目的用户,我不想每个项目都手写 `CLAUDE.md`;希望 Station 看了我最近 20 次任务后告诉我"你经常让 Claude 先 `yarn lint` 再做事,要不要写进 CLAUDE.md?"。
2. 作为新建项目的用户,第一次在 Station 里认领后,希望能一键生成"基于你其它项目 CLAUDE.md 风格的草稿"。
3. 作为严谨的用户,我希望建议永远以 **diff** 形式呈现(不是整文件覆盖),让我能逐条 accept/reject,且历史可追溯。

## 核心价值

`CLAUDE.md` 的质量直接决定 Claude Code 的任务表现,但大多数用户要么没写,要么写一次就不再维护。用户的使用轨迹里已经藏着"我反复教 Claude 的模式",Station 只是把这些隐性模式可视化出来。没这个功能:隐性知识一直隐性,用户每次都要重复教。

## 交互流程

1. 新页面 `/projects/:id/claude-md-advice`。
2. **触发方式**:
   - 主动 — 页面打开即展示最新分析;也可点"立即重新分析"。
   - 自动 — 该项目 done 任务累计 > 10 个阈值时 Station 推 WS 事件 `claude_md:advice_ready`(仅提示,不弹窗)。
3. **分析逻辑**:
   - 取项目最近 20 个 done 任务的 prompt 和 Claude 输出摘要。
   - 调 Haiku(中分级策略 + prompt caching),输出固定 schema:`{patches: [{section, rationale, diff, based_on_task_ids}]}`。
   - 每条 patch 保留"来自哪几个 task_id"的证据链。
4. **呈现**:Monaco diff 视图,逐条 accept/reject;accept 后 Station 写入项目目录 `CLAUDE.md`,并在文件头加 `<!-- station-advised: based on tasks [...]; accepted at <ts> -->` 注释。
5. **失败降级**:
   - Haiku 不可达 → "分析暂不可用,可稍后再试"空态,不消费 LLM 配额。
   - 样本 < 10 → "样本不足"空态 + 文案。
   - 用户若手动改过 `CLAUDE.md`(hash 变) → 下次分析先做三方合并预检,冲突则不写。

## 数据与依赖

- **新表**:`claude_md_advice(id, project_id, generated_at, patches JSON, accepted_patch_ids JSON, based_on_task_ids JSON, source_hash TEXT)`
- **新 API**:`POST /api/projects/:id/claude-md/analyze`、`POST /api/projects/:id/claude-md/apply`
- **复用**:`tasks`、`task_turns` 表
- **WS 事件**:`claude_md:advice_ready`
- **外部服务**:Claude Haiku(必须;无则降级为空态)

## 原则自检

- **对齐真实源** ✅ 最终真理仍是项目里的 `CLAUDE.md`;Station 只产生"待审建议"
- **Unix + 本地优先** ✅ 建议存 SQLite,落盘时才写项目目录;无云服务
- **默认安全 + 透明操作** ✅ 所有写入需逐条 accept;写入 diff 保留 `station-advised` 注释;可完全关闭;Audit Log 留痕
- **优雅降级** ✅ LLM 不可达 / 样本不足 / 用户手改冲突 都有明确降级路径
- **Worker Spawn 不动摇** ✅ 分析是 Station 内部同步调用,不走 Worker

## 开放问题

1. 分析调 Haiku 是否上 prompt caching?20 任务 × 平均 500 token 可能有明显成本。
2. 接受建议后写回 `CLAUDE.md`,是否要**反向同步**到其它项目(跨项目推广共性)?这可能越界,但有价值。
3. 用户手动改过 `CLAUDE.md` 后,Station 下次分析要不要**尊重这些改动**(不重复建议已被手改的部分)?用 git hash 还是语义对比?
4. 是否暴露"建议被拒绝的理由"给 Station 下次分析参考?这会让 Station "学习用户品味",但也可能把用户之前的偶然决定固化为偏见。
5. 若项目没有 `CLAUDE.md`,初始化草稿要不要走一个带确认的"冷启动"流程(显式勾选"参考哪些兄弟项目")?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 5 | 直接提升所有其它任务的表现,ROI 最高 |
| 落地难度 | 4 | LLM prompt 设计 / diff 算法 / 审计链都要仔细;容易做成"像样但不好用" |
| 风险 | 3 | 主要风险是"建议被盲接受"污染项目配置;靠 diff + `station-advised` 注释 + 回滚兜底 |
| 可降级性 | 4 | 可关;已接受的 patch 保留在文件里,用注释可手动 `git revert` 风格回滚 |
| 自我进化属性 | 5 | 最典型的"Station 从使用里变聪明"闭环 |
