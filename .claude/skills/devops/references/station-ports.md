# cc-station 端口与通路速查

## 进程端口

| 角色 | 端口 | 协议 | 进程 |
|---|---|---|---|
| Backend (Fastify) | **5175** | HTTP + WebSocket | `tsx watch src/index.ts` · `yarn dev:backend` |
| Frontend (Vite) | **5174** | HTTP + HMR WS | `vite` · `yarn dev:frontend` |
| Backend 绑定地址 | `127.0.0.1` 默认 | — | 改 `STATION_BIND=0.0.0.0` 才对 LAN |

只占这两个端口。没有数据库端口(SQLite 本地文件),没有注册中心,没有网关。

## Vite 代理表(frontend → backend)

位于 `frontend/vite.config.ts`:

| 前端请求路径 | 代理目标 | 说明 |
|---|---|---|
| `/api/*` | `http://127.0.0.1:5175` | 所有 REST API |
| `/ws` | `ws://127.0.0.1:5175`(`ws: true`) | WebSocket 实时推送 |

**两条都要配**,缺 `/ws` 会导致前端每 ~1 分钟 console.warn `[ws] error`,新数据不实时刷新。

## 后端核心路由

### 认证

| 路径 | 方法 | 说明 |
|---|---|---|
| `/api/auth/login` | POST | body `{password}` · 返 `{expiresAt}` |
| `/api/auth/logout` | POST | 清 session cookie |
| `/api/auth/me` | GET | 返 `{authenticated: bool}` |

Cookie:`station_session=<token>` · `HttpOnly` · `SameSite=Strict`

### 业务

| 路径 | 方法 |
|---|---|
| `/api/tasks` | GET · POST |
| `/api/tasks/:id` | GET · PATCH · DELETE |
| `/api/tasks/:id/status` | PATCH |
| `/api/tasks/:id/rerun` | POST |
| `/api/tasks/:id/restore` | POST |
| `/api/projects` | GET |
| `/api/projects/:id` | GET · PATCH |
| `/api/projects/rescan` | POST |
| `/api/projects/:id/integration/{enable,disable,upgrade}` | POST |
| `/api/integration/global/install` | POST |
| `/api/emails` | GET · POST |
| `/api/emails/:id` | GET |
| `/api/settings` | GET · PATCH(合并 patch,密码空串=保留)|
| `/api/dashboard/summary` | GET |
| `/api/workers` | GET · Worker 池快照 |

### 系统

| 路径 | 方法 |
|---|---|
| `/api/system/health` | GET · `{ok, version, uptime, mock, now}` |
| `/api/system/audit?limit=N` | GET |
| `/api/system/test-email` | POST · 真 SMTP + IMAP 握手测试 |
| `/api/system/dev/inject-email` | POST · **仅 mock IMAP 下**可用,注入假邮件 |

### Hook 通道

| 路径 | 方法 |
|---|---|
| `/api/hook/notify` | POST · 由 `~/.claude/station/hook/notify.js` 调 · 需 `X-Station-Token` 头 |

### WebSocket

| 路径 | 协议 |
|---|---|
| `/ws` | WebSocket(Fastify @fastify/websocket) |

推送的事件类型(payload 定义在 `packages/shared-types`):
- `task:new` · `task:updated` · `task:started` · `task:done` · `task:failed` · `task:log`
- `email:received` · `email:sent`
- `project:discovered` · `project:missing`
- `integration:changed`
- `settings:changed`
- `audit:logged`
- `worker:state`

## 外部网络依赖(关闭 mock 后)

| 方向 | 目标 | 用途 | 端口 |
|---|---|---|---|
| 出 | `smtp.163.com` 等 | 发邮件 | 465 (SSL) 或 587 (STARTTLS) |
| 出 | `imap.163.com` 等 | 收邮件 · IDLE 长连 | 993 (SSL) |
| 出 | `api.anthropic.com` | 邮件 LLM 分类 · `STATION_MOCK_LLM=0` 时 | 443 |
| 出 → 本机 | `claude` CLI 子进程 | `spawn claude -p` 执行任务 | — |

## 端口冲突排查

```bash
# 查 5174 / 5175 被谁占
lsof -i :5174 -i :5175 -sTCP:LISTEN

# 按 PID 干掉
kill <PID>

# 只杀 tsx watch(backend)
pkill -f "tsx watch"

# 只杀 vite(frontend)
pkill -f "vite"
```

macOS 企业代理拦截 127.0.0.1 HTTP 会返 502 → curl 时带 `--noproxy '*'` 或 `unset http_proxy https_proxy`。

## 数据目录(非端口,但运维常用)

| 路径 | 内容 |
|---|---|
| `~/.claude/station/station.db` | SQLite 主库 |
| `~/.claude/station/station.db-{shm,wal}` | WAL 模式伴随文件 |
| `~/.claude/station/runtime.json` | `{port, hookToken}` · notify.js 读这个 |
| `~/.claude/station/hook/notify.js` | Hook 脚本(backend 启动时从源码覆盖写入) |
| `~/.claude/station/station.lock` | 防多实例启动 |
| `~/.claude/station/screenshots/` | 截图缓存(Stage 后续功能) |
| `~/.claude/settings.json` | 全局 Claude Code settings · 含 `_station_managed: true` 的 Stop hook |
| `~/.claude/projects/` | Claude Code 已知项目目录 · Station 严格对齐此处,不凭空创建 |
