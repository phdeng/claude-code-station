# 会话补丁 · PRD 对齐记录

> **日期**:2026-04-20 → 04-21
> **范围**:前端 UI 骨架搭建 + backend 若干关键缺口修复 + 真邮件/真 Claude 端到端跑通
> **基准**:`docs/ClaudeCodeStation-PRD.md` v0.3

本文不修改 PRD,只把本次会话里做的所有改动**按 PRD 章节回扣**,说清楚"哪条改动对应 PRD 哪段设计 · 是按 PRD 做的 / 还是修了偏离 / 还是扩了 PRD 未覆盖的空白"。

---

## 0. 总览:从 0 到"真邮件闭环"

会话开始时仓库已有完整 backend + 前端空骨架。**结束时 PRD §1.3 的核心用户旅程首次真实跑通**:

```
iCloud(<user>@icloud.example)
  ↓ 发"扫 src 代码列 3 个问题,用 <mail-body> 包 HTML"
163 (<station>@163.example) ← IMAP IDLE 拉到
  ↓ mailparser → handleIncomingMail(白名单+token+分类)
cc-station 项目 · pending 任务
  ↓ ProjectWorker spawn claude -p --permission-mode bypassPermissions
真 Claude 跑 ~50 秒 → 生成 HTML 报告
  ↓ <mail-body> 提取 → 跳过 digest 直发 HTML 邮件
iCloud 收件箱 · [Task #xxx Report] 含表格的深色 HTML 报告
```

完全无手动注入,从邮件收到回信全自动。

---

## 1. 按 PRD 章节对齐补丁

### §1 产品概述 / §2 整体架构

| PRD 内容 | 本次实现 |
|---|---|
| §1.3 用户旅程 | ✅ **首次真实跑通**(见上方总览) |
| §2.1 进程模型 · Node + EventEmitter · 无外部队列 | ✅ 后端已是这个形态,本次未动 |
| §2.2 架构图 | ✅ Fastify + SQLite + 4 服务(TaskWorkerPool / IMAPPoller / EmailService / ProjectIntegration)都在跑 |
| §2.3.1 任务执行数据流 | ✅ 完整跑通 · 新增 **`<mail-body>` HTML 回信分支**(扩展,见 §6) |
| §2.3.2 邮件分类数据流 | 🟡 白名单/Token 真跑 · LLM 分类仍走 mock(PRD Stage 2 规划) |

### §3 数据模型

本次没改 schema。仅确认前后端全部对齐了 `packages/shared-types` 的定义。前端 `src/types/index.ts` 改成纯转发:

```ts
export * from '@cc-station/shared-types'
```

避免前端自己定义实体导致和 backend 漂移。这一条直接实现了 PRD §15.2 "不 duplicate 实体定义" 的原则。

### §4 任务池与 Worker 调度

| PRD | 实现 |
|---|---|
| §4.3 ProjectWorker.executeTask 框架 | ✅ 已有 · 本次**补了 2 个缺口** |
| §4.4 全局槽位控制 | ✅ 已有 |
| §4.5 崩溃恢复 `running → failed` | ✅ 已有 |

**本次对 ProjectWorker 的 2 处修订:**

1. **stdin ignore** — `spawnClaude.ts` 加 `stdio: ['ignore', 'pipe', 'pipe']`,避免 claude CLI 空等 3 秒的 `Warning: no stdin data received`
2. **`--permission-mode bypassPermissions`** — spawn 时显式指定,否则项目 `.claude/settings.local.json` 里 bash 白名单会拦掉 Claude 的 sqlite3/curl 等命令,任务看上去"exit 0 完成",实际什么都没做(用户首次报告"任务没执行就显示完成"的根因)

### §5 LLM 邮件分类

PRD 规划 Claude Haiku 4.5 真分类,本次**保留 mock**(`STATION_MOCK_LLM=1`):
- `Anthropic` 实例 `createMockAnthropicClient()` 返回简化 JSON(`taskType: new_task`、`projectHint` 猜第一个 active 项目等)
- 入件链路全真跑,只有分类器那一跳是桩

升级 `STATION_MOCK_LLM=0` + `ANTHROPIC_API_KEY=sk-ant-...` 就能切真分类,代码路径不变。

### §6 通知策略(**本次扩展**)

PRD §6.1 事件矩阵列出 `Started / Done / Failed / Digest / Question Reply`,用的都是固定文本模板。

**本次新增** `[Task #xxx Report]` 事件:当 Claude 在 stdout 里用 `<mail-body>...</mail-body>` 包一段 HTML,ProjectWorker 完成后:
1. 扫 stdout 提取 HTML
2. **跳过 EmailDigester**,直接调 `EmailService.sendTaskNotification({bodyHtml})` 立即发一封
3. 同时**抑制默认的 `Done` 模板通知**(否则会有两封)

**用户侧约定**:在 prompt 里写清 Claude 要做什么,并显式要求"把最终 HTML 包在 `<mail-body>` 标签里"。不需要改 Station,只是 prompt 规范。

**文件改动**:
- `backend/src/services/ProjectWorker.ts` — `extractMailBody()` + stdout buffer + 分支
- `backend/src/services/TaskWorkerPool.ts` — `WorkerDeps` 增 `sendTaskReport`
- `backend/src/app.ts` — `buildDeps` 注入 sendTaskReport 回调

**对齐 PRD**:这是 PRD 未明确的扩展,但完全符合 PRD §1.5 "对齐真实源 / Unix 哲学" 的思路 —— Claude 产生语义内容,Station 只做搬运。可视作 PRD §6.1 事件矩阵的第 6 行,建议未来 PRD 补:

> `[Task #42 Report] <title>` | Claude 输出 `<mail-body>` 时自动触发 | HTML 正文 + 抑制 Done 通知

### §7 项目发现与管理

本次未动。`ProjectDiscoveryService` 在跑,扫到 10+ 个 `~/.claude/projects/` 下的目录。

**发现一个需要 PRD 补充的小 bug**:项目 discovery 有时会撞 SQLite UNIQUE constraint(`projects.claude_project_dir`),应该用 UPSERT 而不是 INSERT。PRD §7.4 没明确这点。

### §8 项目集成管理

| PRD 设计 | 现状 |
|---|---|
| §8.2 全局 Stop Hook 写 `~/.claude/settings.json` · 幂等 · `_station_managed` 标记 | ✅ 已写入 |
| §8.3 backend 按 cwd 过滤 hook 请求 | ✅ `HookReceiver.handle` 有这个逻辑 |
| §8.4 幂等集成管理 · `_station_managed` 标记 | ✅ 有标记 · **但发现双写 bug(见 §9)** |
| §8.5 冲突检测 | ❌ 未实现 |
| §8.6 .gitignore 自动维护 | ❌ 未实现 |
| §8.7 Station 自我同步 `ensureGlobalInstalled` | ✅ 已有 |

**所有 10+ 项目当前 `integrationEnabled = false`** — 意味着:
- hook 被触发但 backend 判 `integration_disabled` → `hook.ignored` 不记 turn
- Skill / MCP 从未下发到任何项目
- 截图(`web-preview-reporter` Skill)链路完全没激活

这不是 bug 是"还没去点"。UI `/projects/:id` 有"启用集成"按钮。

### §9 API 设计

前端全部 22 条 API 调用点都对上了 backend 路由,WS 事件双向通路通过。本次**新增 1 条前端缺失的链路**(不是 API,是应用层):

- `useStationBootstrap()` composable (`frontend/src/composables/useStationBootstrap.ts`)
- 幂等把 5 个 store `load()` + WS 订阅封在一起
- `App.vue` `onMounted`(带 session 刷新路径)和 `Login.vue` 登录成功路径**都调用它**

**修复的 bug**:`App.vue` 是根组件,`onMounted` 只跑一次。首次访问未登录 → push /login → return。用户登录成功后 `router.push('/dashboard')` 只是子路由切换,App.vue 不重 mount → `store.load()` 永远没跑 → **UI 全是 0**。用户最先看到的"界面完全静态"就是这个。

### §10 前端设计

本次**从零实现**(Session 前半:5 阶段交付):
- `frontend/` 全 48 个源文件 · 13 view · 7 kanban · 11 common · 4 layout · 6 store · 6 composable
- Vite 8 + Vue 3.5 + TS 6 + Tailwind v3 + Pinia 3
- Kanban:`vue-draggable-plus`(跨列 FLIP)+ `@formkit/auto-animate`(列内增删)
- `index.html` pre-paint 脚本防 FOUC
- 快捷键序列 `g+d/t/p/e/s` + `?` 速查表

**本次另修的 vite.config.ts**:
- 加 `/ws` proxy + `ws: true` — 没这条前端 WebSocket 永远连不上,收不到 `email:received` 等实时推送,导致用户感觉"新邮件不冒出来"
- 对应 PRD §10.5 "WebSocket 驱动刷新"

### §11 安全设计

PRD §11.2 四层邮件防御本次**全部真实运行过一遍**:

| 层 | 验证情况 |
|---|---|
| sender 白名单 | ✅ `<user>@icloud.example` 匹配 `UserMailAccount.address` |
| REPLY_TOKEN | ✅ 首封没带 token 被 `[REJECTED:missing_reply_token]` 正确拒掉 |
| dangerous_keywords | ✅ 代码路径在,本次未触发 |
| LLM 分级 | 🟡 mock 实现,代码路径在 |

**邮件设置重构**(按用户反馈)—— PRD §3.2.7 `settings` 表 + §5/§6 未对邮件角色做清晰分层。本次把 `EmailSettings` 拆成 **两个明确角色**:

```ts
interface EmailSettings {
  station: StationMailAccount   // Station 登录 SMTP/IMAP 的技术账号(含密码)
  user: UserMailAccount          // ALLOWED_SENDER + 通知收件方(纯地址)
  replyToken: string
}
```

建议未来 PRD 把 §3.2.7 补成这个分层,更清晰。

### §12 部署与运行

本次确认/用到的:
- `~/.claude/station/station.db` · `station.db-wal` · `station.db-shm`
- `~/.claude/station/runtime.json` — `{port: 5175, hookToken: "default-token"}`
- `~/.claude/station/hook/notify.js` — 1214 bytes 脚本
- 仓库根 `.env` — Station 凭据(见 §最后 .env 快照)

### §13 实施计划

PRD §13.1 分阶段:

| 阶段 | PRD 范围 | 本次达成 |
|---|---|---|
| Stage 1 MVP | Fastify 骨架 · 单项目 Worker · IMAPPoller 简化版 · SMTP 通知 · 前端 Login+Dashboard+Projects | ✅ 完成,且**前端做到了原计划 Stage 3 的完整度**(全 11 页面 · 看板拖拽 · 模态路由) |
| Stage 2 LLM 分类 + 多 Worker | 真 LLM + 多项目并发 | 🟡 多项目并发已跑(4 个 Worker),LLM 仍 mock |
| Stage 2+ imapflow 真实现 | 属于 Stage 2 范围 | ✅ **本次提前做了**(imapflow + mailparser + IDLE + 指数退避重连 + 本地 `processedUids` 兜底) |
| Stage 3 | 任务完整生命周期 UI | ✅ 前端已就位 · **backend 侧 HookReceiver 仍是半成品(见 §14)** |
| Stage 4 通知合并 | EmailDigester 5 分钟合并 | ✅ 已有;`<mail-body>` 报告特意绕开 digest 直发 |
| Stage 5 打磨 | 快捷键 / 暗色主题 / 审计 | ✅ 前端已就位 |

### §14 风险与应对

PRD §14.1 列的风险,本次**实际遇到并处理**了 3 条:

| PRD 风险 | 本次实际症状 | 补丁 |
|---|---|---|
| "better-sqlite3 跨平台装包" | 未遇到 | — |
| "Gmail IMAP 偶尔被限连" | **163 的 IDLE 每 60 秒服务端踢一次**(不是限连,是 163 这家的 IDLE 上限) | IMAP 客户端加**自动指数退避重连** + 每分钟稳定跑 |
| "Station 升级时 schema 变化" | 未遇到 | — |
| "长任务超时 kill 后 transcript 不全" | 未遇到 | — |
| **(PRD 未列)163 / 某些 IMAP 服务器不认 \Seen flag** | uid 1320712308 被反复 fetch 13 次 | 本地 `processedUids: Set<string>` 兜底,脱离服务器端 Seen 可靠性假设 |

建议 PRD §14 增补一条"IMAP 服务端 \Seen flag 写入不可靠 · 需本地 UID 去重兜底"。

### §15 关键决策

本次尊重/落实的 PRD 决策:
- Fastify + better-sqlite3 + TS ✅
- Vue 3 + Vite + Tailwind(手写)✅
- 每项目一个 Worker(Node async)· 项目间并行 · 项目内串行 ✅
- Worker Spawn 不驻 CLI ✅
- Stop Hook 全局 + MCP/Skill 项目级 ✅
- Hook 用 HTTP POST 带 token ✅

---

## 2. 扩展 PRD 未明确的设计

### 2.1 `<mail-body>` HTML 报告约定

Claude 在响应 stdout 里用 `<mail-body>HTML</mail-body>` 包一段,Station 提取后直发 HTML 邮件 + 抑制 Done 通知。

**使用示例**(用户 prompt):

```
统计 cc-station 任务池,用 bash + sqlite3 查 ~/.claude/station/station.db
输出要求:把最终 HTML 包在 <mail-body>...</mail-body> 之间。
```

**对应实现:**
- 正则:`/<mail-body>([\s\S]*?)<\/mail-body>/i`
- 位置:`backend/src/services/ProjectWorker.ts` `extractMailBody()`
- 绕过 digester 的点:`app.ts` 新增 `sendTaskReport` callback 直调 `EmailService.sendTaskNotification({bodyHtml})`

### 2.2 前端 bootstrap composable

`frontend/src/composables/useStationBootstrap.ts` — 把 `auth.me` 检查后的 5 个 `store.load()` + WS 订阅封成幂等函数,两条路径调用(直接刷新 / 登录成功后)。填补了 App.vue 根组件只 mount 一次的缺陷。

### 2.3 Vite `/ws` 代理

```ts
proxy: {
  '/api': { target: 'http://127.0.0.1:5175', changeOrigin: true },
  '/ws':  { target: 'ws://127.0.0.1:5175', ws: true, changeOrigin: true },  // ← 新增
}
```

没这行前端 WebSocket 永远连不上 → 实时推送失效。建议 PRD §12.3 开发模式部分补一句提醒。

---

## 3. 仍偏离 PRD 的 bug(待修,不阻塞)

| 位置 | 问题 | PRD 期望 |
|---|---|---|
| `backend/src/services/HookReceiver.ts` | 只把 Stop 的 `hook_event_name` 存成 turn,没读 `transcript_path` 文件、没解析 `[SHOT:]` 标记 | PRD §2.3.1 期望"保存 turn + screenshot 到 DB" |
| `~/.claude/settings.json` 全局 Stop hook | **装了两份**,一份有 `_station_managed` 一份没有 | PRD §8.4 幂等 · 应该只有一份带标记 |
| `EmailService.handleIncomingMail` | 只处理 `new_task`,`rerun`/`question` 落到 `IMAPPoller` 分发但代码路径粗糙 | PRD §5.4 定义了 4 种 taskType 的清晰处理 |
| `EmailDigester` | 5 分钟合并窗口未实测 | PRD §6.2 层 2 |
| 截图链路 | 4 段全缺(Skill 没下发 · Hook 不读 transcript · screenshots 表 0 条 · SendMailInput 无 attachments) | PRD §8.1 + 附录 A.2 |
| `repositories/projects.ts:insert` | 遇重复 `claude_project_dir` 抛 UNIQUE 错(应 UPSERT) | PRD §7.4 未明确 |

---

## 4. 本次真实跑通的端到端链路(存档)

**配置:**
```dotenv
STATION_SMTP_PASSWORD=<163 授权码>
STATION_IMAP_PASSWORD=<同上>
STATION_MOCK=0
STATION_MOCK_SMTP=0
STATION_MOCK_IMAP=0
STATION_MOCK_LLM=1
STATION_MOCK_CLAUDE=0
CLAUDE_BIN=/usr/local/bin/claude
```

**settings 表邮件角色:**
- station · `<station>@163.example` · smtp 465 / imap 993
- user · `<user>@icloud.example`

**闭环数据点(`~/.claude/station/station.db`):**
- inbound:3 封(`em_8sW40_cbua` / `em_78ivp2pN5a` / `em_CqqG2bnhQX`)
- outbound:21 封(Started + Report + 总结邮件等)
- tasks:8+ 条,其中 `task_fIm3VL` / `task_NuQiXB` / `task_rg99FY` 都是 `source=email` 的真链路任务
- audit_log:完整流水

---

## 5. 建议 PRD 下一版(v0.4)补的内容

1. **§3.2.7 settings 表** 明确 `email` 字段的 `station` / `user` 分层
2. **§6.1 事件矩阵**新增 `[Task #xxx Report]` 行(HTML 正文,mail-body 触发)
3. **§7.4 项目发现**改为 UPSERT 语义
4. **§11.2 四层防御**说明 `[REJECTED:reason]` 格式是前缀约定,UI 会按此渲染
5. **§12.3 开发模式**补 Vite `/ws` 代理配置
6. **§14.1 风险**增"IMAP \Seen flag 不可靠 · 需本地 UID 去重兜底"
7. **§附录 A** 补 `<mail-body>` 约定(Claude 输出 HTML 成邮件正文的协议)

---

## 6. 会话产出文件索引

**新建:**
- `frontend/` 整个目录(48 文件)
- `frontend/src/composables/useStationBootstrap.ts`
- `docs/session-2026-04-20-patch-alignment.md`(本文档)

**修改的 backend 关键文件:**
- `backend/src/infra/spawnClaude.ts` — `--permission-mode bypassPermissions` + stdin ignore
- `backend/src/infra/imapClient.ts` — 从 TODO 占位改为 imapflow 真实现
- `backend/src/services/ProjectWorker.ts` — stdout buffer + mail-body 提取 + sendTaskReport 分支
- `backend/src/services/TaskWorkerPool.ts` — WorkerDeps 加 `sendTaskReport`
- `backend/src/app.ts` — `sendTaskReport` 回调实现

**修改的 frontend 关键文件:**
- `frontend/vite.config.ts` — 加 `/ws` 代理
- `frontend/src/App.vue` — bootstrap 路径调用
- `frontend/src/views/Login.vue` — 登录成功后调 bootstrapStation
- `frontend/src/views/Settings.vue` + `frontend/src/stores/settings.ts` — 邮件两角色分层 UI + type

**backend 依赖新增:**
- `mailparser@^3.x` · `@types/mailparser`(解析 IMAP 拉到的原始邮件 RFC822)
- `imapflow` 已有(Stage 1 已装,本次才真正用上)
