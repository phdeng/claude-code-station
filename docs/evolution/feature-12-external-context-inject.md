# Feature 12 — external-context-inject

prompt 或邮件正文里的 Linear / GitHub URL 自动只读抓取 issue / PR 描述,拼进 prompt 上下文。

## 用户故事

1. 作为用户,我常在邮件里写"请看 https://github.com/foo/bar/issues/42 然后..." 后面跟指令;希望 Station 自动把 issue 描述拉下来拼进 prompt,Claude 不用再问"这个 issue 里说了什么"。
2. 作为不想装 MCP 的用户,我希望这套上下文注入是开箱即用 —— 配好 token 就能用,不需要额外 server。
3. 作为隐私敏感的用户,我希望所有抓取都是**只读 + 本地缓存**,而且每次用哪个 URL 在 Audit Log 里可审计。

## 核心价值

当前用户在 prompt 里丢 URL 时,Claude 自己要么靠训练数据猜,要么启动额外的 WebFetch。前者不准,后者慢且需要用户主动开启工具。Station 做一个轻量预处理,把"人给 URL → Claude 手动点"的摩擦抹平。

## 交互流程

1. **URL 匹配**(IMAPPoller 和 task 创建入口共用预处理):
   - 白名单:`github.com/.../issues/<n>`、`github.com/.../pull/<n>`、`linear.app/.../issue/<id>`、可扩展
   - 每 URL 抓取 `title / body / labels / author / state`(PR 再带 `changed_files_summary`)
2. **抓取**:
   - 凭据从 `.env` 读(`GITHUB_TOKEN` / `LINEAR_API_KEY`),没配就只能抓公开 issue;失败则跳过
   - 结果入 `external_contexts` 缓存 24 小时,相同 URL 重复用缓存
3. **注入**:在 prompt 前加一段 `[EXTERNAL_CONTEXT:<url>]` 块,格式稳定,Claude 可直接阅读;Audit Log 记录注入摘要。
4. **呈现**:任务详情页显示"已注入 N 个外部上下文"徽标,点击查看具体内容。
5. **降级**:
   - 无 token / 抓取 401 / 网络错误 → 跳过,prompt 原文透传,UI 标注"未注入"原因
   - URL 不在白名单 → 不动,让 Claude 自己决定用不用 WebFetch

## 数据与依赖

- **新表**:`external_contexts(id, source ENUM[github|linear|...], url, fetched_at, payload JSON, expires_at)`
- **新 API**:`GET /api/external-contexts?task=<id>`
- **复用**:prompt 预处理钩子(和 Feature 02 模板展开同一个钩子点)
- **WS 事件**:无
- **外部服务**:GitHub API / Linear API(只读)

## 原则自检

- **对齐真实源** ✅ 外部数据明确标注来源 + 抓取时间,不替代 Claude 自己查的能力,只做预加载
- **Unix + 本地优先** ✅ 缓存在本机 SQLite;不依赖 MCP server 或云 relay
- **默认安全 + 透明操作** ✅ 凭据 `.env`;白名单机制;可关;每次注入有 Audit Log
- **优雅降级** ✅ 抓不到就跳过,链路不断
- **Worker Spawn 不动摇** ✅ 只在 prompt 构造阶段发生,Worker 看到的是已注入后的 prompt 字符串

## 开放问题

1. 凭据存储:`.env` 和已有 `STATION_*` 配置并列即可,还是要进一步加密(OS keychain)?后者跨平台成本高。
2. **私有仓库**:默认禁用还是白名单 per-repo?私有仓库一旦自动抓取,误发邮件可能泄漏敏感信息。
3. 抓取内容长度:issue body 可能很长,需要截断策略(首 2000 字符?摘要?);如果 truncate 是否要加 `[TRUNCATED]` 标记。
4. 注入格式对 Claude 的理解影响:`[EXTERNAL_CONTEXT:<url>]` vs Markdown 引用块,哪个 Claude 处理得更稳定?
5. 是否支持扩展第三方 URL(Notion / Slack 链接)?扩展模型要不要做成 plugin 形式?一旦开放插件就要考虑沙箱,复杂度跃升。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | GitHub / Linear 用户收益明显;不用这些的人价值为零 |
| 落地难度 | 2 | URL 匹配 + REST 调用 + 缓存都是常规活;主要工作量在异常/超时处理 |
| 风险 | 2 | 主要风险是私有内容泄漏到 LLM;靠白名单 + 可关兜底 |
| 可降级性 | 5 | 完全可关;缓存表删了无副作用 |
| 自我进化属性 | 3 | 让 Station 主动为任务"备课";随着抓取缓存积累,未来可做相关 issue 推荐 |
