# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 仓库当前状态

**实现阶段,可直接启动运行。** 仓库已经是一个完整的 yarn workspaces monorepo:

- `backend/` — Fastify + better-sqlite3 + TS,监听 `127.0.0.1:5175`,4 个核心服务(TaskWorkerPool / IMAPPoller / EmailService / ProjectIntegration)
- `frontend/` — Vue 3 + Vite + Tailwind + Pinia,dev server 在 `127.0.0.1:5174`,`/api` 和 `/ws` 通过 Vite proxy 转到后端
- `packages/shared-types/` — 前后端共用的类型定义(`@cc-station/shared-types`)
- `docs/ClaudeCodeStation-PRD.md` — v0.3 架构 PRD,仍是所有实现决策的权威来源

`~/.claude/station/` 已经在本机创建过,`station.db` 有数据。首次启动时由 backend 自动 init schema。

## 启动应用

**一次性准备(repo 根)**

```bash
yarn install          # 装所有 workspace 依赖(根 + backend + frontend + shared-types)
```

**环境变量(repo 根,首次启动前建)**

后端按优先级从高到低加载:
1. `<repo>/.env.local` — **本机敏感凭据**(SMTP 密码 / API key / 密码 hash),`.gitignore` 已忽略,永不进 git
2. `<repo>/.env` — **项目默认配置**(mock 开关、端口、CLAUDE_BIN 路径等),敏感字段留空
3. `backend/.env` — 包级兜底(几乎不用)

**最小起步 · `.env`(零凭据全 mock)**

```dotenv
STATION_MOCK=1                  # SMTP/IMAP/Anthropic/Claude 全走本地桩
STATION_PORT=5175
STATION_BIND=127.0.0.1
LOG_LEVEL=info
# 留空 → AuthService fallback 到默认密码 "cc-station"
STATION_ADMIN_PASSWORD_HASH=
STATION_HOOK_TOKEN=
```

**真链路 · 加一份 `.env.local`**(同目录,只放敏感值)

```dotenv
# 163 客户端授权码 / Gmail App Password
STATION_SMTP_PASSWORD=xxxxxxxxxxxxxxxx
STATION_IMAP_PASSWORD=xxxxxxxxxxxxxxxx
# 邮件 LLM 分类(可选)
ANTHROPIC_API_KEY=sk-ant-...
```

此时把 `.env` 里 `STATION_MOCK=0` 分别把 `STATION_MOCK_SMTP/IMAP/CLAUDE=0` 打开即可真跑;LLM 分类保留 `STATION_MOCK_LLM=1` 也行。

完整的变量清单见 `.env.example`。**规则:敏感值全放 `.env.local`,公共配置放 `.env`**。

**启动两个进程**

需要两个终端(或后台跑)。顺序建议先后端:

```bash
# 终端 1 — backend,tsx watch 热重载
yarn dev:backend
# 看到 "🚀 Station backend ready  port: 5175  bind: 127.0.0.1" 即可

# 终端 2 — frontend,Vite 热重载
yarn dev:frontend
# 看到 "VITE vX.X  ready in XXXms  Local: http://127.0.0.1:5174/"
```

**访问**

打开 <http://127.0.0.1:5174/login>,用默认密码 `cc-station` 登录。Vue 前端只访问自身 5174,所有 `/api/*` 和 `/ws` 通过 Vite proxy 透给 backend:5175。

**校验**

```bash
# 后端健康
curl -s http://127.0.0.1:5175/api/auth/me
# → {"authenticated":false}

# 前端 + proxy 通路
curl -s http://127.0.0.1:5174/api/auth/me
# → {"authenticated":false}
```

**停止**

`Ctrl+C` 任一进程。数据都落在 `~/.claude/station/station.db`,重启会恢复。

**常见坑**

- **端口占用**:`lsof -i :5175` / `:5174` 找老进程 kill 掉。backend 因为是 tsx watch,改代码会自己重载,不要开两个实例
- **corp 代理拦本地请求返 502**:`curl` 带 `--noproxy '*'`,或 `unset http_proxy https_proxy`
- **首次登录失败说"密码不正确"**:确认 `.env` 里 `STATION_ADMIN_PASSWORD_HASH` 是空字符串,这样 AuthService 才会走默认 `cc-station` fallback;如果你之前设过 hash,要么改成正确密码,要么删掉那行
- **mock 模式看不到真邮件**:`STATION_MOCK=1` 时 IMAP/SMTP/LLM/Claude 全是桩,不会真发不会真收。要跑真链路就关 mock 并填凭据

**邮箱平台兼容性(`STATION_SMTP_PASSWORD` / `STATION_IMAP_PASSWORD`)**

这两个参数本质是 nodemailer / imapflow 的 `auth.pass`,**协议层不挑平台** —— 任何支持 SMTP AUTH(`LOGIN`/`PLAIN`)的邮箱都能用。SMTP 端口自动判断:`465` 走 SSL,其他走 STARTTLS。

**验过 / 主流可用(需开 2FA 才能拿到独立应用密码)**

| 平台 | SMTP | IMAP | 密码叫法 |
|---|---|---|---|
| 163 / 126 · 网易系 | `smtp.163.com:465` | `imap.163.com:993` | 客户端授权码 |
| Gmail 个人 | `smtp.gmail.com:465` | `imap.gmail.com:993` | App Password |
| iCloud | `smtp.mail.me.com:587` | `imap.mail.me.com:993` | 应用专用密码 |
| QQ / 企业邮 | `smtp.qq.com:465` | `imap.qq.com:993` | 授权码 |
| Outlook / Hotmail 个人 | `smtp.office365.com:587` | `outlook.office365.com:993` | App Password |
| Yahoo / Zoho / Fastmail | `smtp.<provider>:465` | `imap.<provider>:993` | App Password |

**几类例外要记住**

- **Proton Mail / Tutanota** — 不开公共 SMTP/IMAP。Proton 需装 [Bridge](https://proton.me/mail/bridge) 本地中转(付费账户),Station 连 `127.0.0.1:1025/1143`
- **Google Workspace / Microsoft 365 企业** — 管理员可能关闭 SMTP AUTH 或强制 OAuth2,个人账号普遍没这问题
- **OAuth2** — 当前 backend 只支持密码认证(`auth: { user, pass }`);要接 Gmail/MS 企业 OAuth2 需要改 `smtpClient.ts` + `imapClient.ts` 的 `auth` 字段为 XOAUTH2 结构,协议库(nodemailer / imapflow)已原生支持

**换平台只改 2 处,不动代码**

1. `.env.local` 里两个密码字段
2. UI `/settings` 页的"Station 邮箱"卡 · host/port/address(写进 DB `settings` 表)

**"用户邮箱"(ALLOWED_SENDER)完全无平台限制**:Station 只向它发信 + 匹配 from 白名单,不登录它。填 Proton / Tutanota / 任何地址都行 —— 这是为什么把邮件账户拆成 `StationMailAccount` + `UserMailAccount` 两个角色(PRD 演进里补的设计,见 `packages/shared-types/src/settings.ts`)。

## 核心设计文档

`docs/ClaudeCodeStation-PRD.md` (v0.3,约 1940 行) 是**唯一权威设计源**。任何实现决策都应先在 PRD 中定位对应章节,而非凭经验发挥。

读 PRD 的建议顺序:
- **§1.5 关键设计哲学** — 理解为何采取某些选择的思想根基(对齐真实源、Unix 哲学、默认安全、优雅降级、透明操作)
- **§2.1–2.4 整体架构与并发模型** — 进程模型 / 数据流 / 并发三条硬规则
- **§15.1 已拍板的 13 项关键决策** — 不需从头再讨论的选型结论
- **§3 数据模型** — 所有表结构已定稿,实现时直接对齐
- **§4–§8** — 各模块细节,按需查阅

## 已锁定的关键决策(改前必先读 PRD)

这些决策来自 PRD §15.1,是跨越整个代码库的架构前提,**不要在局部实现时擅自推翻**:

- **后端**:Fastify + better-sqlite3 + TypeScript(Node.js 单进程,不拆微服务,不引外部队列/Redis)
- **前端**:Vue 3 (Composition API) + Vite + Tailwind(手写,不用 UI 组件库);Pinia 做状态,不引 SWR/TanStack Query
- **并发模型**:每项目一个 Worker(Node async 循环,非 OS 进程);项目间并行,**项目内严格串行**;全局槽位上限 `min(3, cores-1)`
- **任务执行**:**Worker Spawn 模型** — 每个任务独立 `spawn claude -p`,任务完成子进程退出,**不托管长驻 CLI**
- **紧急任务**:插队**不中断**当前任务(避免半修改文件),完成后立即执行
- **项目来源**:严格模式 — 项目列表完全对齐 `~/.claude/projects/`,**禁止在 Station 里凭空创建项目**
- **集成部署**:Stop Hook 写**全局** `~/.claude/settings.json`;Playwright MCP + Skill 写**项目级** `<project>/.mcp.json` 和 `.claude/skills/`;后端按 cwd 过滤
- **幂等管理**:所有 Station 注入的配置都用 `_station_managed` 标记,启用/禁用/升级反复执行不出错
- **邮件分类**:完全交给 Claude Haiku 4.5,输出固定 JSON schema;失败兜底为 `ambiguous` 进收件箱
- **微信聊天三层分路**(PRD §5.4 / 5.6 / 5.7):`question` / `ambiguous` → 浅聊天(Haiku + DB context,快);`deep_question` → 深聊天(只读 `claude -p` 在项目 cwd 里跑,仅 Read/Glob/Grep + plan 模式,60s 超时);`new_task` / `rerun` → 任务路径(Worker + bypassPermissions + 全工具,30min 超时)· **三条路径的 tool / cwd / timeout 组合是安全边界的一部分,别串台**
- **Hook 传输**:子进程通过 `notify.js` HTTP POST 到本地 `/api/hook/notify`,带 `X-Station-Token` 校验
- **安全**:Web UI 必须加密码认证(bcrypt 存 `.env` 不入 DB);默认 bind 127.0.0.1;邮件通道四层防御(sender 白名单 + reply token + dangerous keywords + LLM)
- **类型共享**:前后端共用 `packages/shared-types`,不要在 frontend 或 backend 里再 duplicate 实体定义 —— 类型不一致会让 API 合约静默漂移

## 仓库文件说明

- `package.json`(根) — yarn workspaces 入口;暴露 `dev:backend` / `dev:frontend` / `build` / `type-check` / `test` / `lint` 脚本
- `backend/` — Fastify 服务;入口 `src/index.ts`,分层 `routes/ · services/ · repositories/ · infra/`,`tsup` 打产物
- `frontend/` — Vue 3 SPA;入口 `src/main.ts`,所有 API 调用走 `src/api/client.ts`,WS 订阅走 `src/composables/useWebSocket.ts`
- `packages/shared-types/` — `Task / Project / Email / Settings / AuditLogEntry / WS event payloads` 等,backend 和 frontend **都** `import from '@cc-station/shared-types'`
- `docs/ClaudeCodeStation-PRD.md` — 架构 PRD,实现时的规范书
- `.env.example` — 完整环境变量注释;首次启动按 §启动应用 抽最小子集写到 `.env`
- `start-claude.sh` / `start-claude.bat` — **与 Station 项目本身无关**,用户交互式启动 `claude` CLI 的快捷菜单
- `.claude/settings.json` — 启用 `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`(让当前 Claude 会话能用 agent teams 特性)
- `.claude/skills/` — 本会话可用的技能,见下方列表

## 协作基本原则

- **先读后写** — 修改前理解现有结构;涉及架构问题先查 PRD 对应章节
- **先问后做** — 需求不明确时主动澄清;不擅自假设推翻 PRD 决策
- **原子提交** — 每次提交对应一个逻辑完整的变更
- 代码里的注释默认不写,除非表达的是"为什么"而非"做了什么"
- 前端改动影响 API 合约时,先改 `packages/shared-types` 再双边对齐,不要只改一侧

## 已激活的技能

- **code-refactor** — 代码重构与优化助手,识别重复模式并提取通用组件
- **commit** — 智能结构化提交信息生成(conventional commits)
- **debug-framework** — 系统化调试框架(调查-分析-测试-实施 四步法)
- **deep-reading-notes** — 深度阅读专家,复杂内容转化为结构化 Markdown 笔记
- **dev-brainstorm** — 开发头脑风暴助手(需求分析、技术选型、架构讨论)
- **devops** — cc-station 专属运维(启停 backend/frontend、操作 SQLite、排查 IMAP/SMTP/WS/Hook、切换 mock 模式)
- **expert-architect** — 专家级全栈架构师
- **expert-product-manager** — 专家级产品经理
- **fullstack-workflow** — 全栈开发工作流智能助手
- **multi-expert-code-review** — 多专家代码评审系统(架构师/性能/安全/总审官 4 角色协作)
- **shadcn-ui** — 基于 shadcn/ui 构建前端项目(注意:本项目前端 PRD 指定手写 Tailwind,不引组件库;仅在用户明确要求时使用)
