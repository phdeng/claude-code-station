# Stage 1 · MVP 完整闭环

**工时**:5.5d · **状态**:✅ 已完成 · **关键度**:最高(不达 DoD 不推进 Stage 2)

---

## 本阶段目标

**完整 UI 创建 → Worker spawn → 邮件通知 → Hook 接收的闭环可跑,替代现有 Python 版**。不含 LLM 真实分类(Stage 2)、不含 digest 合并窗口(Stage 4)、不含 cancel 主动 kill(Stage 3)、不含 CLI daemon(Stage 5)。

---

## 关键交付物清单

1. **DB schema + migrations/001** —— 9 张表(projects / tasks / turns / screenshots / emails / task_logs / settings / audit_log / auth_sessions)+ 关键索引 + outbound CHECK 约束
2. **Repository 层** —— 每表一个(9 个)+ `mappers.ts` 负责 row↔domain + `index.ts` 工厂
3. **Infra 层 + Mock 工厂** —— smtp / imap / anthropic / spawnClaude 各两版(real + mock);`createInfra()` 工厂按 env 返回实例
4. **Service 层(12 个)** —— TaskService / TaskWorkerPool / ProjectWorker / ProjectDiscoveryService / ProjectIntegrationService / LLMClassifier(暂用 mock)/ IMAPPoller(简化版,无 LLM)/ EmailService / EmailDigester(占位,stage 4 实现)/ HookReceiver / SettingsService / AuthService
5. **Fastify 应用** —— middleware(auth / errorHandler)+ 11 条路由 + WebSocket `/ws`
6. **首次启动流程** —— `bootstrap()`:crash recovery → ensureGlobalInstalled → discovery.scan → workerPool.startAll → imapPoller.start → listen
7. **前端 API/WS 切换** —— `src/api/client.ts` + `src/composables/useWebSocket.ts`;6 个 store 从 `useStorage` 改成 `ref + api.get + subscribeWs`;`Login.vue` 走真 `/api/auth/login`;删除 `useSeedData` / `useMultiTab` / `data/mockSeed.ts`
8. **EmailCompose 重写** —— "项目→任务→主题→正文"三步选择(outbound 强约束)

---

## 前置依赖

- Stage 0 完成并 DoD 通过
- `better-sqlite3` 原生编译环境(macOS:`xcode-select --install`;Linux:`build-essential`)

---

## 实施子任务(按顺序)

### 1. DB 层(1d)

1. 写 `src/db/migrations/001_initial.sql`(9 表 + 索引 + CHECK)
2. 写 `src/db/index.ts`(better-sqlite3 singleton + WAL + foreign_keys + 测试环境走 `:memory:`)
3. 写 `src/db/migrate.ts`(按版本号跑 `.sql`)
4. 写 `src/repositories/mappers.ts`(row↔domain 转换)
5. 写 9 个 Repository:`projects / tasks / emails / turns / screenshots / taskLogs / settings / audit / auth`
6. 写 `src/repositories/index.ts` 工厂返回 `Repositories` 对象

### 2. Infra 层 + Mock(1d)

1. `src/infra/logger.ts`(pino)
2. `src/infra/eventBus.ts`(typed EventEmitter · 14 类 backend 事件)
3. `src/infra/smtpClient.ts`(nodemailer)+ `.mock.ts`(内存 + 导出 `getCapturedOutbound`)
4. `src/infra/imapClient.ts`(imapflow 占位)+ `.mock.ts`(内存队列 + `injectMockEmail`)
5. `src/infra/anthropicClient.ts`(Haiku 占位,stage 2 填)+ `.mock.ts`(关键字规则)
6. `src/infra/spawnClaude.ts`(真实 spawn + timeout kill)+ `.mock.ts`(node 模拟 2-4s)
7. `src/infra/fs.ts`(expandHome + safeJoin)
8. `src/infra/index.ts` 工厂:**运行时读 env**(不是模块加载时)

### 3. Service + Auth + 核心路由(1d)

1. `SettingsService`(单 JSON blob 存储 + 深 merge + 密码掩码)
2. `AuthService`(bcrypt + session token + 5 次失败 10 分钟锁)
3. `TaskService`(createTask / updateStatus / rerun / cancel / softDelete / restore,全部发 `task:*` 事件)
4. Fastify app 装配:`@fastify/cookie` + `@fastify/websocket`
5. `middleware/auth.ts`(public paths 白名单 + cookie verify)
6. `middleware/errorHandler.ts`(统一 `{error:{code,message}}` 响应)
7. 路由:`/api/auth/*` + `/api/tasks/*` + `/api/settings` + `/api/system/*`

### 4. Worker 系统(1d)

1. `ProjectWorker`:5s 轮询 `nextPending` → atomic `claim` → spawn → 批量 flush task_logs(100 行 / 200ms)→ updateStatus → emit events → notifyEmail
2. `TaskWorkerPool`:全局 `runningSlots` Set + `acquireSlot` 超限 1s 轮询 + `startForProject` / `stopForProject`
3. 路由:`GET /api/workers` 返回状态快照
4. WS 广播:`registerWebSocket` 订阅 eventBus `'*'` 转发

### 5. Project Discovery + Integration(0.5d)

1. `ProjectDiscoveryService.scan()`:列 `~/.claude/projects/` → 对每个目录读 jsonl 第一行 `cwd` 字段(fallback 朴素反推)→ 对齐 DB(新增 / 标 missing)
2. `startPeriodic()` 用 `getIntervalMs` 驱动 setTimeout 递归
3. `ProjectIntegrationService.ensureGlobalInstalled()`:写 notify.js + runtime.json + 修改 `~/.claude/settings.json` 的 `Stop` 数组(幂等 `_station_managed` 标记)
4. `enableForProject` / `disableForProject`:写项目级 `.mcp.json` + `.claude/skills/{web-preview-reporter,station-collaborator}/SKILL.md`
5. 路由:`/api/projects/*` + `/api/projects/:id/integration/*` + `/api/integration/global/install`

### 6. HookReceiver(0.5d)

1. 路由 `POST /api/hook/notify`:token 校验(`X-Station-Token`)→ 过滤 cwd 不在管辖项目 → integration 未启用 → 正常时写 turn
2. notify.js 模板内嵌 `src/services/ProjectIntegrationService.ts` 常量,首次启动时拷到 `~/.claude/station/hook/`

### 7. IMAP/SMTP 简化版(0.5d)

1. `EmailService.sendTaskNotification()`:强制校验 projectId + (taskId | digestTaskIds);走 infra.smtp;写 emails 表
2. `EmailService.notifyTaskEvent(task, event)`:构造 `[Task #xxxxxx Started/Done/Failed] title` 主题 + body
3. `EmailService.handleIncomingMail()`:四层过滤(sender / reply_token / dangerous_keywords / LLM 分类兜底)→ mock 分类 → 写 inbound
4. `IMAPPoller.start()`:订阅 infra.imap → 调 EmailService → **本阶段只处理 new_task**(rerun/question 留 stage 2)
5. 路由:`/api/emails` (GET/POST) + `/api/emails/:id`

### 8. 前端切换(0.5d)

1. `src/api/client.ts`(fetch wrapper + 401 跳 /login)
2. `src/composables/useWebSocket.ts`(单例 WS + 重连 + listener set + 4401 不重连)
3. 6 个 store 改造:`items = ref<T[]>([])` + `async load()` + `subscribeWs` 内部订阅更新
4. `Login.vue` 调 `/api/auth/login` 处理 ApiError 错误码
5. `App.vue` onMounted:`/api/auth/me` 检查登录 → 并发 load 所有 stores
6. `EmailCompose.vue` 重写为项目→任务→主题→正文
7. `Settings.vue` 移除 `useSeedData`;"保存全部"按钮 PATCH /api/settings
8. 删除 `useSeedData.ts` / `useMultiTab.ts` / `data/mockSeed.ts`

---

## 验收标志(DoD)

- [x] `yarn workspace cc-station-backend test` 至少 10 个单测 + 集成测绿
- [x] mock 模式下完整端到端:
  - [ ] 登录(默认密码 `cc-station`)返回 cookie
  - [ ] POST 创建任务 → ProjectWorker spawn mock claude → 2-4s 后 done → captured SMTP 有 Started + Done 两封
  - [ ] 开第二 tab 订阅 WS,看到 `task:updated` 事件
  - [ ] Station 重启 → status=running 的任务变成 failed 'station_restarted',pending 保留
- [ ] `/api/emails` POST 缺 `projectId/taskId` 返回 400 `outbound_missing_association`
- [ ] `~/.claude/settings.json` 被注入 `_station_managed:true` 的 Stop hook
- [ ] `~/.claude/station/{hook/notify.js, runtime.json}` 正确生成
- [ ] 前端:刷新后 stores 从 API 重载;WS 事件能实时更新 Kanban;Login.vue 错误码正确显示

---

## 已识别风险与缓解

| 风险 | 缓解 |
|---|---|
| config 模块加载时评估 env → 测试 `beforeEach` 设 env 太晚 | `createInfra()` 内部**运行时**再读 `process.env.STATION_MOCK_*`,覆盖 config 值 |
| better-sqlite3 async 循环 vs 同步写 | WAL 模式 + 单进程 · 无并发问题 |
| task_logs 高频写爆 | 100 行 / 200ms 批量 flush |
| Worker 僵尸子进程 | spawn 带 `detached: true`,timeout 时 `kill(-pid, SIGTERM)` kill 进程组 |
| SMTP mock 导出的 `captured` 数组跨测试污染 | 每个测试末尾调 `clearCapturedOutbound()` |
| Fastify 5 的 `logger` 参数类型 | test 环境传 `logger: false`,dev/prod 传 options |
| TS `erasableSyntaxOnly` 禁用 constructor 参数属性 | ApiError 改为显式字段声明 |

---

## 对齐 PRD

- §2 架构 · §3 数据模型 · §4 任务池 · §6 通知(简化版)· §7 项目发现 · §8 集成 · §9 API · §11 安全 · §12.5 首次启动

---

## 交付链接

- 代码:`backend/src/` 大部分、`frontend/src/api/` + `composables/useWebSocket.ts` + stores 全部
- 测试:`backend/src/{db,integration,index}.test.ts`
- 冒烟脚本:`docs/test/smoke.md` § Stage 1
