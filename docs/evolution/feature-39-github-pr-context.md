# Feature 39 — github-pr-deep-context

在 F12 external-context-inject 基础上,对 GitHub PR 做深度上下文增强:diff / review comments / CI 状态 / 相关 issues 链路,让 Claude "像 maintainer 一样读 PR"。

## 用户故事

1. 作为让 Claude 评审 GitHub PR 的用户,希望它不只看 title + body,还能看到**diff / 评论线程 / CI 结果**,像我一样读透 PR。
2. 作为要让 Claude 接手"把某 PR 继续做完"的用户,希望 Station 自动把 PR 的未解决 review comments 拉进 prompt。
3. 作为关心 API 配额的用户,希望 GitHub API 调用**严格缓存**,同一 PR 24h 内只抓一次。

## 核心价值

F12 只是"URL → title/body 简单抓取",对 PR 远远不够。PR 的价值在 diff 和讨论。F39 让 Claude "秒变 senior reviewer",对 review / continuation / 合并前检查场景极有价值。没这个:Claude 只看 PR 描述,实际理解深度远不如"读过 diff 和评论"的同事。

## 交互流程

1. 当 URL 匹配到 `github.com/.../pull/<n>`,GitHubPREnricher 拉取:
   - PR metadata(title / body / state / author / base / head)
   - Diff(files changed / additions / deletions,截断大 PR 到前 N 个文件或 10KB)
   - Review comments + conversations(未解决优先)
   - CI status(checks API,当前 failing 状态)
   - Linked issues(`closes #xxx` 自动跟踪)
2. 组装成一个结构化 `[GITHUB_PR:<url>]` 块注入 prompt:
   ```
   ## PR #42: Refactor auth middleware
   **Author**: xxx | **Status**: open | **CI**: 2 failing
   **Unresolved comments** (3):
   - [on src/auth.ts:42] ...
   **Diff summary**: ...
   ```
3. **缓存策略**:
   - 每次抓取入 `github_pr_cache` 表(24h TTL)
   - 相同 URL 直接用缓存;增量检查"是否有新 comments"用 ETag
4. **失败降级**:
   - 无 token:只抓公开 PR 的 metadata(无 diff / comments API)
   - API 超限(Rate limit):回退到 F12 的简单抓取模式
   - 网络错误:展示"PR 上下文未加载,Claude 将只看到 URL"

## 数据与依赖

- **新表**:`github_pr_cache(id, repo_full, pr_number, fetched_at, etag, payload_json, expires_at)`
- **Settings 字段**:`integrations.github.pr_deep_context.enabled / max_diff_kb / include_ci`
- **新 API**:
  - `POST /api/integrations/github/pr/refresh?url=`
  - `GET /api/integrations/github/pr/status` — 配额使用
- **复用**:F12 的 URL 匹配器和 prompt 预处理钩子
- **外部服务**:GitHub REST API(只读)

## 原则自检

- **对齐真实源** ✅ GitHub 是真源;缓存明确标注 fetched_at,过期刷新
- **Unix + 本地优先** ✅ 缓存在本机;无中间 relay
- **默认安全 + 透明操作** ✅ 默认关(需配 token);每次注入的 PR URL 有 audit log
- **优雅降级** ✅ 无 token / 超限 / 网络错 每档都有降级
- **Worker Spawn 不动摇** ✅ prompt 构造阶段注入,不改 spawn

## 开放问题

1. **Diff 长度控制** — 大 PR 可能 500 文件,全放进 prompt 会爆 token。建议 truncate 策略 + "仅关键文件"启发式(跳过 lock 文件 / 生成代码)。
2. **私有仓库 token 权限** — 只读最小权限还是全 repo?建议最小(`repo:read`),明确告知用户。
3. **Webhook 选项** — 是否提供 Webhook 接收方式而非主动拉取?复杂度高,建议 v1 只做拉取。
4. **与 "Claude Code 官方 GitHub 集成"关系** — Claude Code 可能有自己的 GH 集成;Station 这个是否冗余?建议查证后决定。
5. **CI 状态敏感度** — 有些 CI 跑很久,checks API 结果滞后;是否在 prompt 注释"CI 状态采于 X 时刻"?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | GitHub 重度用户每天都会用;Claude 质量提升显著 |
| 落地难度 | 3 | API 调用 + 缓存 + token 管理 + truncate 策略 |
| 风险 | 3 | 私有 repo 泄漏 / API 超限 是主要风险 |
| 可降级性 | 5 | 关闭回到 F12 简单抓取,无副作用 |
| 自我进化属性 | 3 | 缓存积累后可做"相似 PR 推荐",但 v1 不做 |
