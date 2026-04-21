---
name: devops
description: cc-station 的运维技能。用于启动/停止/重启 backend(Fastify)和 frontend(Vite)、检查服务状态、操作 SQLite、排查 IMAP/SMTP/WebSocket/Hook 故障、切换 mock 模式。当用户说"启动后端"、"启动前端"、"重启服务"、"stop backend"、"服务状态"、"查询任务"、"清空数据"、"换邮箱平台"、"hook 不生效"、"登录失败"、"IMAP 断线"、"看板是 0"等运维话术时触发。也可在 Agent 执行测试前使用此技能确保服务就绪。
---

# cc-station 运维技能

## 项目架构(一眼速览)

```
┌─────────── 用户浏览器 ───────────┐
│ http://127.0.0.1:5174            │  ← Vite dev server (frontend)
└────────┬───────────┬─────────────┘
         │ /api/*    │ /ws
         │           │
    ┌────▼───────────▼───────────────┐
    │ Vite proxy(vite.config.ts)     │
    └────────────┬───────────────────┘
                 │
         ┌───────▼────────┐
         │ 127.0.0.1:5175 │  ← Fastify backend (tsx watch 热重载)
         │  · REST /api   │
         │  · WebSocket   │
         │  · /api/hook   │
         └───────┬────────┘
                 │
         ┌───────┴────────────────────┐
         │ ~/.claude/station/         │
         │  ├── station.db (SQLite)   │
         │  ├── runtime.json          │
         │  └── hook/notify.js        │
         └────────────────────────────┘
```

**4 个后台服务(backend 内同一进程)**:`TaskWorkerPool` · `IMAPPoller` · `EmailService/EmailDigester` · `ProjectDiscoveryService`。

## 快速启动(两个进程,分两个终端)

```bash
# 终端 1 · backend 热重载
cd <repo>
yarn dev:backend
# 期望看到:
#   imap · connecting  host: imap.163.com  (真链路时)
#   🚀 Station backend ready  port: 5175  bind: 127.0.0.1
#   infra · mock flags  isMocked: { smtp, imap, anthropic, claude }

# 终端 2 · frontend(Vite 已配 /api 和 /ws 两条 proxy)
yarn dev:frontend
# 期望看到:
#   VITE v8.x  ready in XXX ms
#   Local:  http://127.0.0.1:5174/
```

**访问**:<http://127.0.0.1:5174/login> · 默认密码 `cc-station`

## 常用运维命令

### 健康检查(两个方向)

```bash
# 直连 backend
curl -s --noproxy '*' http://127.0.0.1:5175/api/system/health | python3 -m json.tool
# → { ok, version, uptime, mock:{smtp,imap,anthropic,claude}, now }

# 经 frontend Vite proxy 验证整链路
curl -s --noproxy '*' http://127.0.0.1:5174/api/auth/me
# → {"authenticated":false} 说明 proxy 通
```

注意:macOS 有企业代理拦截本地 HTTP 会返 502,**加 `--noproxy '*'`**。

### 登录拿 cookie(后续 curl 用)

```bash
curl -s --noproxy '*' -c /tmp/cc.jar \
  -X POST -H 'Content-Type: application/json' \
  -d '{"password":"cc-station"}' \
  http://127.0.0.1:5175/api/auth/login
# → {"expiresAt": <ms>}

# 之后所有受保护端点都 -b /tmp/cc.jar 带 cookie
```

### 停止 / 重启

**backend**(tsx watch 不会自动吃新 `.env`,**必须手动重启**):

```bash
# 干净停:kill 占 5175 的进程 + 清残留 tsx watch
for p in $(lsof -ti :5175); do kill $p 2>/dev/null; done
pkill -f "tsx watch" 2>/dev/null
sleep 2
lsof -ti :5175 && echo STILL || echo FREE

# 重启
cd <repo> && yarn dev:backend
```

**frontend**:

```bash
for p in $(lsof -ti :5174); do kill $p 2>/dev/null; done
sleep 2
cd <repo> && yarn dev:frontend
```

**一起干净重启**(开发常用):

```bash
for p in $(lsof -ti :5175 -ti :5174); do kill $p 2>/dev/null; done
pkill -f "tsx watch" 2>/dev/null
# 然后在两个终端分别 yarn dev:backend / yarn dev:frontend
```

## 数据库操作(SQLite)

**位置**:`~/.claude/station/station.db`
**配套文件**:`station.db-shm` · `station.db-wal`(WAL 模式)· `runtime.json` · `station.lock`

```bash
# 看所有表
sqlite3 ~/.claude/station/station.db ".tables"

# 任务池快照
sqlite3 ~/.claude/station/station.db \
  "SELECT id, status, urgency, title FROM tasks WHERE deletedAt IS NULL ORDER BY createdAt DESC LIMIT 20" \
  -header -column

# 邮件列表
sqlite3 ~/.claude/station/station.db \
  "SELECT id, direction, smtpStatus, substr(subject,1,50) FROM emails ORDER BY createdAt DESC LIMIT 10" \
  -header -column

# 项目列表 + 集成状态
sqlite3 ~/.claude/station/station.db \
  "SELECT id, name, status, integrationEnabled FROM projects" -header -column

# settings 整 JSON(key=all)
sqlite3 ~/.claude/station/station.db \
  "SELECT value FROM settings WHERE key='all'" | python3 -m json.tool

# 审计日志尾部
sqlite3 ~/.claude/station/station.db \
  "SELECT event, detail, datetime(createdAt/1000,'unixepoch','localtime') FROM audit_log ORDER BY createdAt DESC LIMIT 20" \
  -header -column
```

### 清空数据(保留 schema)

```bash
# 先停 backend 再删库,否则 WAL 会恢复
for p in $(lsof -ti :5175); do kill $p; done; sleep 2
rm ~/.claude/station/station.db*
# 再 yarn dev:backend,migrations 自动重建空库
```

### 只清某张表

```bash
sqlite3 ~/.claude/station/station.db "DELETE FROM emails"
sqlite3 ~/.claude/station/station.db "DELETE FROM tasks"
sqlite3 ~/.claude/station/station.db "UPDATE projects SET integrationEnabled=0"
```

## Mock 模式切换

`.env` 的 mock 开关 · **改完必须重启 backend**(tsx watch 不会自动吃新环境变量):

```dotenv
# 全 mock(零凭据,什么都走桩)
STATION_MOCK=1

# 细粒度(在 STATION_MOCK=0 时生效)
STATION_MOCK_SMTP=0      # 关 = 真发 163/Gmail
STATION_MOCK_IMAP=0      # 关 = imapflow 真连
STATION_MOCK_LLM=1       # 开 = mock 关键字分类,省 API 费用
STATION_MOCK_CLAUDE=0    # 关 = 真 spawn claude -p
```

`isMocked` 状态从 `/api/system/health` 或 backend 启动日志的 `infra · mock flags` 能看到。

## 邮件真链路自检

```bash
# 登录后
curl -s --noproxy '*' -b /tmp/cc.jar -X POST http://127.0.0.1:5175/api/system/test-email
# → {"smtp":true,"imap":true,"mock":{...}}

# smtp:false = 163/Gmail 握手失败 → 多半是 .env.local 密码错或平台没开 SMTP AUTH
# imap:false = 同理,检查 IMAP 主机/端口/授权码
```

**敏感凭据优先级**:`.env.local` > `.env` > `backend/.env`。SMTP/IMAP 密码永远放 `.env.local`,见 CLAUDE.md"邮箱平台兼容性"。

## Hook 与项目集成

**全局 Stop Hook** 自动注入(backend 每次启动 `ProjectIntegrationService.ensureGlobalInstalled()` 幂等重写):
- `~/.claude/settings.json` 加一条带 `_station_managed: true` 的 Stop hook
- `~/.claude/station/hook/notify.js` 覆盖写入(脚本内容硬编码在 backend 源码)
- `~/.claude/station/runtime.json` 写入 `{port, hookToken}`

**项目级集成**(UI `/projects/:id` 手动点"启用集成",或调 API):
```bash
curl -s --noproxy '*' -b /tmp/cc.jar \
  -X POST http://127.0.0.1:5175/api/projects/<projectId>/integration/enable
# 会写 <project>/.mcp.json + .claude/skills/web-preview-reporter/SKILL.md + station-collaborator/SKILL.md
```

**重装全局 Hook**(settings.json 被别的工具覆盖后修复):
```bash
curl -s --noproxy '*' -b /tmp/cc.jar \
  -X POST http://127.0.0.1:5175/api/integration/global/install
```

## 核心路由速查(省去翻代码)

| 路径 | 方法 | 用途 |
|---|---|---|
| `/api/auth/login` | POST | `{password}` 登录 · 默认 `cc-station` |
| `/api/auth/me` | GET | 看 session |
| `/api/auth/logout` | POST | 登出 |
| `/api/system/health` | GET | 健康 + mock flags |
| `/api/system/test-email` | POST | SMTP + IMAP 真握手测试 |
| `/api/system/audit?limit=N` | GET | 审计流水 |
| `/api/system/dev/inject-email` | POST | mock IMAP 时注入假邮件 |
| `/api/tasks` · `/api/tasks/:id` | GET / POST / PATCH / DELETE | 任务 CRUD |
| `/api/tasks/:id/rerun` · `/restore` | POST | 重做 / 软删恢复 |
| `/api/projects` · `/projects/rescan` | GET / POST | 项目 + 重扫 |
| `/api/projects/:id/integration/{enable,disable}` | POST | 项目集成开关 |
| `/api/emails` · `/api/emails/:id` | GET / POST | 邮件列表 / 发件 |
| `/api/settings` | GET / PATCH | 业务设置(邮件账号、安全、行为)|
| `/ws` | WebSocket | 实时推送 `task:*` · `email:*` · `project:*` · `audit:logged` 等 |
| `/api/hook/notify` | POST | Claude Stop hook 回调 · 带 `X-Station-Token` |

## 触发此技能的话术(非穷举)

- "启动/停止/重启 后端" · "start/stop/restart backend"
- "启动前端" · "start frontend"
- "服务状态" · "check health" · "跑起来没"
- "查一下任务/邮件/项目/审计"(引导到 sqlite3 或 curl)
- "清空数据" · "重置" · "reset db"
- "切到真邮件" · "关 mock" · "enable real SMTP"
- "换邮箱平台" · "怎么配 163/Gmail/iCloud"
- "hook 不生效" · "重装 global hook"
- "IMAP 断线" · "163 每分钟断一次"
- "登录失败" · "看板是 0" · "界面不刷新"
- "执行测试前" · Agent 主动检查服务是否就绪

## 细节参考

更深的故障排查在 `references/troubleshooting.md`,端口 / Vite proxy / WS 握手细节在 `references/station-ports.md`。

## 关键规则(别踩)

### 必须遵守

- **改 `.env` / `.env.local` 后必须手动重启 backend** · tsx watch 只监听 TS 文件变化,不重新加载 dotenv
- **改 `settings.email.station.*` 地址后也必须重启 backend** · SMTP/IMAP client 在 `buildDeps()` 时注入,运行中不会热切
- **执行 `rm station.db*` 前先停 backend** · WAL 模式下活进程会从 WAL 恢复数据,删不干净
- **backend 只接受 127.0.0.1 默认** · 改 `STATION_BIND=0.0.0.0` 暴露 LAN 要同步评估密码/token 强度

### 推荐做法

- 发现端口被占,先看是不是自己开了第二个 `yarn dev:backend` 实例(tsx watch 会占但 Vite 也可能因 HMR ws 冲突表现异常)
- 真 IMAP 链路下每分钟一次 `imap · connection closed / reconnect` 是**正常**的(163 IDLE 60s 服务端超时),不是 bug
- 任务卡 pending 永不启动 → 多半 `ProjectWorker` 没启(看 `/api/workers` 或 backend 启动日志的 `worker · start`);项目 status = `missing` 时 Worker 不会跑
- 任务秒完成 exit 0 无 logs → 多半 `STATION_MOCK_CLAUDE=1` 或 `CLAUDE_BIN` 未配(infra 会兜底 fallback 到 mock)
