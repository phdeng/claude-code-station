# Feature 46 — permission-preapproval-queue

针对 Claude CLI 常见的 permission prompts(例:`Do you want to allow Bash?`),用户可预先配置"某项目允许 X 工具"白名单,Station 自动应答,无需人工介入。

## 用户故事

1. 作为频繁被"允许 Bash?"打断的用户,希望对 `project-a` 配置"允许 Bash / Read / Write,但禁止 Web_Search",Station 自动应答。
2. 作为安全敏感用户,希望预批仅限"该任务 session 内"或"单任务"生效,不是全局永久。
3. 作为希望保留最终控制的用户,任何**危险工具**(如执行未知 URL / 删文件)永远需人工确认,不被预批。

## 核心价值

Claude Code 为安全频繁插入 permission prompts,远程场景下等同卡死。当前方案是"给邮件回复指令",延迟高。F46 从源头解:基于历史和配置,把重复已确认的工具自动批准,保留真正值得人看的请求。没这个:远程 + permission 是硬伤,大多任务 stuck 在这里。

## 交互流程

1. Settings 新页"权限预批":
   - 每项目一个配置块:白名单工具列表(Bash / Read / Write / Edit / Grep / Glob / ...)
   - 白名单作用域:`per_task` / `per_session` / `permanent`
   - 黑名单(永不自动批)
2. Worker spawn 后,stdout 监测 permission prompt:
   - 解析出"要求的工具"(对齐 Claude CLI 实际 prompt 格式)
   - 查白名单 → 匹配就自动从 stdin 写入"y\n"
   - 不匹配 → 进入"等待人工"(触发 F03 pulse),同时走 F30 邮件带 quick action
3. **审计**:每次自动应答都写 `preapproval_events` 表:
   - task_id / tool / matched_rule / responded_at
4. **失败降级**:
   - 检测模式变化(Claude CLI 更新了 prompt 格式):自动回退到"不自动应答",alert 管理员
   - 白名单解析失败:保守默认"全部需人工"

## 数据与依赖

- **新表**:
  - `preapproval_rules(id, project_id NULL, tool_name, scope, permanent BOOL, created_at)`
  - `preapproval_events(id, task_id, tool_requested, rule_id, responded_at, auto_or_manual)`
- **Settings 字段**:`preapproval.enabled / default_mode`
- **新 API**:
  - CRUD `/api/preapproval/rules`
  - `GET /api/preapproval/events`
- **复用**:spawnClaude infra、F03 pulse
- **WS 事件**:`preapproval:matched` / `preapproval:waiting`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 权限规则是用户显式配置;自动应答都 audit
- **Unix + 本地优先** ✅ 纯本地规则匹配
- **默认安全 + 透明操作** ✅ **默认全部需人工**(最保守);预批需用户显式开;黑名单覆盖白名单
- **优雅降级** ✅ 模式变化自动退到安全态;解析失败保守
- **Worker Spawn 不动摇** ⚠️ **关键** — 依赖 stdin 应答 Claude 子进程,需确认 Claude CLI 支持此交互方式(通常 TTY 或 pipe)。如不支持,需 fallback(例如 F30 邮件 quick action)

## 开放问题

1. **Claude CLI prompt 格式稳定性** — 这是硬依赖,若 Claude 内部升级改 prompt 格式,功能瞬间失效。建议定期"回归测试 CLI 版本兼容性"。
2. **stdin 应答的可靠性** — 子进程 stdin 可能缓冲或 TTY 要求;需要充分测试 `spawn` 选项(`shell: false`, `stdio: ['pipe', 'pipe', 'pipe']`)。
3. **危险工具黑名单** — 哪些工具应默认黑(`Web_Fetch` 任意 URL / `Bash` 含 `rm -rf`)?建议默认黑:Bash 带特定高危正则、外部网络抓取、任何 root/sudo 调用。
4. **预批效果可见性** — 用户怎么知道"这个任务没等我因为自动批了 5 次"?建议任务详情页显示"预批事件列表"。
5. **全项目白名单的安全性** — 会不会被利用?建议对"全项目+permanent"组合需二次确认才能保存。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 5 | 对 permission 频繁打断的用户是质的提升;远程场景几乎是"必需" |
| 落地难度 | 4 | stdin 交互 + prompt 解析 + 规则匹配 + 安全黑名单,工程量较大,且依赖 Claude CLI 行为 |
| 风险 | 4 | **最高风险** — 错误自动批可能让 Claude 执行危险操作;需要黑名单 + 审计 + UI 强警告多重兜底 |
| 可降级性 | 4 | 关闭即退到"全需人工"默认,数据保留 |
| 自我进化属性 | 3 | 静态规则;可根据历史自动推荐白名单(基于"哪些工具总被人工批")进入学习 |
