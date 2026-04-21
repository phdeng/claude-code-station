# Claude Code Station

**语言 / Languages:** **简体中文** · [English](./README.en.md)

> 把 Claude Code 从"命令行工具"升级为"个人远程协作工作站"。

Station 给 Claude Code 添加任务池、邮件远程操控、自动截图报告、多项目并发等能力。出差/通勤路上用邮件指挥,回来桌面一眼看到结果。

---

## 仓库结构

```
cc-station/
├── frontend/                  # Vue 3 + Vite + Tailwind · UI
├── backend/                   # Node + Fastify + SQLite · API / Worker / 邮件
├── packages/
│   └── shared-types/          # 前后端共享的 TS 类型
├── docs/
│   ├── ClaudeCodeStation-PRD.md              # 架构 PRD v0.3.1
│   └── session-2026-04-20-patch-alignment.md # 补丁对齐 PRD 的记录
├── package.json               # yarn workspaces 根
├── tsconfig.base.json
├── .env.example               # 带注释的模板
└── .env.local                 # 本机敏感凭据(.gitignore 已忽略)
```

Monorepo,yarn workspaces。前端、后端、共享类型三个 workspace。

---

## 快速启动

需要:Node 22+、yarn 1.22、macOS/Linux(Windows 基本可用但 daemon 路径未完全覆盖)。

```bash
# 1. 安装依赖(首次)
yarn install

# 2. 环境配置 · 详见下方"环境变量分层"
cp .env.example .env          # 公共配置
touch .env.local              # 本机敏感凭据(.gitignore 已忽略)

# 3. 开发模式(前后端双启)
yarn dev:backend    # → http://127.0.0.1:5175
yarn dev:frontend   # → http://127.0.0.1:5174(自动 proxy /api/* 和 /ws)

# 4. 打开 UI
open http://127.0.0.1:5174/login    # 默认密码 cc-station

# 5. 生产构建
yarn build
yarn workspace cc-station-backend start  # 直接 node dist/index.js
# 或用 CLI(推荐):
cd backend && yarn build
./dist/cli.js start   # 后台 daemon
./dist/cli.js status  # 查看状态
./dist/cli.js logs --follow
./dist/cli.js stop
```

---

## 环境变量分层

后端按优先级从高到低加载(先加载的赢):

1. `<repo>/.env.local` — **本机敏感凭据**(SMTP 密码 / API Key / bcrypt hash),`.gitignore` 已忽略
2. `<repo>/.env` — **项目默认配置**(mock 开关 / 端口 / `CLAUDE_BIN`),敏感值留空
3. `backend/.env` — 包级兜底,几乎不用

**最小起步 · `.env`(零凭据全 mock):**

```dotenv
STATION_MOCK=1
STATION_PORT=5175
STATION_BIND=127.0.0.1
LOG_LEVEL=info
STATION_ADMIN_PASSWORD_HASH=     # 留空 → 默认密码 "cc-station"
```

**真链路 · `.env.local`(同目录,只放敏感值):**

```dotenv
# 163 授权码 / Gmail App Password
STATION_SMTP_PASSWORD=xxxxxxxxxxxxxxxx
STATION_IMAP_PASSWORD=xxxxxxxxxxxxxxxx
# 可选:真 LLM 邮件分类
ANTHROPIC_API_KEY=sk-ant-...
```

然后把 `.env` 里 `STATION_MOCK=0`,分别 `STATION_MOCK_SMTP=0` / `STATION_MOCK_IMAP=0` / `STATION_MOCK_CLAUDE=0` 即可真跑。不想烧钱可保留 `STATION_MOCK_LLM=1`。

完整变量清单见 [`.env.example`](./.env.example)。

---

## Mock 模式(无凭据即可跑闭环)

开发时无需真 Gmail / Anthropic key,加环境变量即可:

```bash
STATION_MOCK=1 yarn dev:backend
```

此模式下:
- SMTP 发件进内存(不真发),通过 `/api/system/dev/inject-email` 注入"收件"
- IMAP 入队走内存
- Anthropic 分类走关键字规则(urgent/question/rerun 凭正则匹配)
- `spawn claude` 走 node 模拟 2-4 秒 + 95% 成功率的假实现

UI 右上角的 mock 徽章会标注哪些信道在 mock 状态。

细粒度开关:`STATION_MOCK_SMTP` / `STATION_MOCK_IMAP` / `STATION_MOCK_LLM` / `STATION_MOCK_CLAUDE`。

---

## 核心特性

| 领域 | 状态 | 说明 |
|---|---|---|
| 任务池 | ✅ | 创建 / 取消 / 重做(打回)/ 软删恢复 / 紧急插队 |
| Worker 调度 | ✅ | 每项目独立 async 循环,全局 `min(3, cores-1)` 槽位,项目内严格串行 |
| Worker Spawn | ✅ | 每任务独立子进程;崩溃恢复 running→failed |
| 邮件通道 | ✅ | 真 IMAP(imapflow + mailparser · IDLE + 指数退避重连 + 60s 兜底 poll)+ 四层防御(sender/token/keywords/LLM)+ 真 SMTP |
| LLM 分类 | ✅ | Claude Haiku 4.5 分类;失败兜底 ambiguous |
| 邮件合并 | ✅ | 5 分钟窗口聚合,紧急直发,首条单发 |
| **outbound 强约束** | ✅ | 所有发件必须关联 projectId + (taskId \| digestTaskIds);DB CHECK + API 400 双层校验 |
| **`<mail-body>` HTML 报告** | ✅ | Claude 在响应里用 `<mail-body>...</mail-body>` 包 HTML,Station 跳过 digest 直接把 HTML 作为邮件正文发,且抑制默认的 Done 通知 |
| 项目发现 | ✅ | 严格对齐 `~/.claude/projects/`,启动 + 5 分钟周期扫描 |
| 集成管理 | ✅ | 全局 Stop Hook(`~/.claude/settings.json`)+ 项目级 Playwright MCP + Skill;`_station_managed` 幂等标记 |
| Hook 接收 | ✅ | `/api/hook/notify` + `X-Station-Token` + cwd 过滤 |
| 实时推送 | ✅ | WebSocket `/ws` 推 task/worker/email/audit 等 14 类事件 |
| CLI daemon | ✅ | `claude-station start/stop/status/logs/restart` |
| 认证 | ✅ | bcrypt 单密码 + HttpOnly Cookie + 5 次失败锁 10 分钟 |
| 双角色邮箱 | ✅ | Station 账号(SMTP/IMAP 登录) + 用户账号(ALLOWED_SENDER);PRD §6.5 |

---

## 与 PRD 对应

详细架构见 `docs/ClaudeCodeStation-PRD.md` v0.3.1。关键章节对应:

| PRD 章节 | 实现位置 |
|---|---|
| §2 架构 | `backend/src/app.ts`(bootstrap)+ `frontend/src/App.vue` |
| §3 数据模型 | `backend/src/db/migrations/001_initial.sql` |
| §4 任务调度 | `backend/src/services/ProjectWorker.ts` + `TaskWorkerPool.ts` |
| §5 LLM 分类 | `backend/src/infra/anthropicClient.ts`(real + mock) |
| §6 通知策略 | `backend/src/services/EmailService.ts` + `EmailDigester.ts` |
| §6.5 双角色账号 | `packages/shared-types/src/settings.ts`(StationMailAccount + UserMailAccount) |
| §7 项目发现 | `backend/src/services/ProjectDiscoveryService.ts` |
| §8 集成管理 | `backend/src/services/ProjectIntegrationService.ts` |
| §9 API | `backend/src/routes/*.ts` |
| §11 安全 | `backend/src/middleware/auth.ts` + `errorHandler.ts` + auth 四层 |
| §12 部署 | `backend/src/cli.ts`(daemon) |

---

## 开发流程

```bash
# 全仓库类型检查
yarn type-check

# 后端测试(10 个单测 + 集成测)
yarn workspace cc-station-backend test

# 前端生产构建
yarn workspace cc-station-frontend build

# 后端生产构建(tsup 单文件 bin)
yarn workspace cc-station-backend build
```

### 添加新字段

- 数据模型变化:改 `packages/shared-types/src/*.ts`(前后端自动同步)
- DB schema 变化:加 `backend/src/db/migrations/002_*.sql`,migration runner 自动按版本号跑新文件

---

## 排错 FAQ

**Q:`yarn install` 报错 "Couldn't find package is-glob..."**
A:瞬时网络问题,重试 `yarn install --network-timeout 120000`。

**Q:better-sqlite3 编译失败**
A:macOS 需要 `xcode-select --install`;Linux 需要 `build-essential`;Node 22+ 必须。

**Q:默认密码是什么?**
A:`.env` 未设 `STATION_ADMIN_PASSWORD_HASH` 时,默认 `cc-station`。生产必改。
生成 hash:`node -e "console.log(require('bcrypt').hashSync('你的密码', 10))"`。

**Q:Hook 不生效**
A:`~/.claude/settings.json` 里需要有 `_station_managed: true` 的 Stop hook 条目。启动 Station 会自动注入;若被覆盖,在 Web UI 点"集成 → 重装全局 Hook"。

**Q:mock 模式下怎么触发"入件"?**
A:
```bash
curl -X POST http://127.0.0.1:5175/api/system/dev/inject-email \
  -H "Content-Type: application/json" \
  -b /tmp/session.cookie \
  -d '{"from":"you@personal.com","subject":"紧急 · 改登录页","bodyText":"修个 bug\ncc-station-token-xxx"}'
```
注意正文需含 reply token(默认 `cc-station-token-*`,见 Settings 页)。

**Q:163 IMAP 每分钟断一次,正常吗?**
A:正常。163 的 IDLE 有 ~60 秒服务端超时。IMAP 客户端内部自动指数退避重连,同时本地维护 `processedUids: Set<string>` 防止 163 不认 `\Seen` flag 导致重复处理。

**Q:登录后看板是 0,刷新也不刷新新邮件**
A:硬刷新 `Cmd+Shift+R`。如果数据还是 0,多半是 session 失效 → 去 `/login` 重登。新邮件不实时冒出来通常是 WebSocket 连接断了 —— 打开浏览器 DevTools Console 看有没有 `[ws] error`,确认 `vite.config.ts` 的 `/ws` 代理带了 `ws: true`。

---

## 协议

MIT(计划;根 package.json 未显式设置 license 字段)
