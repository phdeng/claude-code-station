# Claude Code Station

**Languages:** [简体中文](./README.md) · **English**

> Turn Claude Code from a command-line tool into a personal remote workstation.

Station adds a task pool, email remote control, automatic screenshot reports, and multi-project concurrency on top of Claude Code. Dispatch jobs over email while commuting, then come home to results already queued on your desktop.

---

## Repo Layout

```
cc-station/
├── frontend/                  # Vue 3 + Vite + Tailwind · UI
├── backend/                   # Node + Fastify + SQLite · API / Worker / Email
├── packages/
│   └── shared-types/          # TS types shared by frontend and backend
├── docs/
│   ├── ClaudeCodeStation-PRD.md              # Architecture PRD v0.3.1
│   └── session-2026-04-20-patch-alignment.md # Patch log · PRD-section-aligned
├── package.json               # yarn workspaces root
├── tsconfig.base.json
├── .env.example               # Annotated template
└── .env.local                 # Your secrets (gitignored)
```

Yarn workspaces monorepo — three workspaces: `frontend`, `backend`, `shared-types`.

---

## Quick Start

Prereqs: **Node 22+**, **yarn 1.22**, macOS or Linux (Windows works but daemon paths aren't fully covered).

```bash
# 1. Install (first time)
yarn install

# 2. Environment config — see "Environment Layout" below
cp .env.example .env             # public defaults
touch .env.local                 # your secrets (gitignored)

# 3. Run in dev (two terminals)
yarn dev:backend    # → http://127.0.0.1:5175
yarn dev:frontend   # → http://127.0.0.1:5174 (auto-proxies /api/* and /ws)

# 4. Open the UI
open http://127.0.0.1:5174/login    # default password: cc-station

# 5. Production build
yarn build
yarn workspace cc-station-backend start    # node dist/index.js
# or the CLI (recommended):
cd backend && yarn build
./dist/cli.js start      # daemon
./dist/cli.js status
./dist/cli.js logs --follow
./dist/cli.js stop
```

---

## Environment Layout

Backend loads env files in this priority order (earlier wins):

1. `<repo>/.env.local` — **your machine's secrets** (API keys, SMTP passwords, bcrypt hashes). Gitignored, never committed.
2. `<repo>/.env` — **project defaults** (mock switches, ports, `CLAUDE_BIN`). Safe to share once scrubbed.
3. `backend/.env` — package-level fallback, rarely used.

**Minimum zero-credential `.env`:**

```dotenv
STATION_MOCK=1                     # stub out SMTP/IMAP/Anthropic/Claude entirely
STATION_PORT=5175
STATION_BIND=127.0.0.1
LOG_LEVEL=info
STATION_ADMIN_PASSWORD_HASH=       # empty → defaults to password "cc-station"
```

**To go real, add `.env.local` with secrets:**

```dotenv
# 163 auth code / Gmail App Password / etc.
STATION_SMTP_PASSWORD=xxxxxxxxxxxxxxxx
STATION_IMAP_PASSWORD=xxxxxxxxxxxxxxxx
# Optional: real LLM email classification
ANTHROPIC_API_KEY=sk-ant-...
```

Then flip the mock switches in `.env`: `STATION_MOCK=0` with `STATION_MOCK_SMTP=0`, `STATION_MOCK_IMAP=0`, `STATION_MOCK_CLAUDE=0`. Keep `STATION_MOCK_LLM=1` if you don't want to pay for real classification.

Full variable reference: [`.env.example`](./.env.example).

---

## Mock Mode (no credentials required)

`STATION_MOCK=1` stubs every external dependency so you can exercise the full UX without any real account:

- **SMTP** goes to in-memory "outbox"; the UI marks mocked channels visually.
- **IMAP** enqueues from memory; inject fake inbound mail via `POST /api/system/dev/inject-email`.
- **Anthropic classifier** runs a keyword regex (urgent / question / rerun detection).
- **`spawn claude`** simulates 2-4 second runs with a 95% success rate.

Fine-grained toggles: `STATION_MOCK_SMTP` · `STATION_MOCK_IMAP` · `STATION_MOCK_LLM` · `STATION_MOCK_CLAUDE`.

---

## Core Features

| Area | Status | Notes |
|---|---|---|
| Task pool | ✅ | Create / cancel / rerun (with parent link) / soft-delete + restore / urgent queue-jump |
| Worker scheduling | ✅ | One async loop per project, global slot cap `min(3, cores-1)`, strict serial per project |
| Worker Spawn | ✅ | Each task is its own `claude -p` child; crash recovery marks `running → failed` on restart |
| Email channel | ✅ | Real IMAP (imapflow) + four-layer defense (sender / token / keywords / LLM) + real SMTP |
| LLM classifier | ✅ | Claude Haiku 4.5 real; falls back to `ambiguous` on failure |
| Email digest | ✅ | 5-minute merge window, urgent sent immediately, first reply always solo |
| **Outbound strong-binding** | ✅ | Every outbound must reference `projectId` + (`taskId` or `digestTaskIds`); enforced at both DB CHECK and API 400 |
| **`<mail-body>` HTML reports** | ✅ | When Claude wraps output in `<mail-body>...</mail-body>`, Station skips the digest and sends the HTML as the email body |
| Project discovery | ✅ | Strict alignment with `~/.claude/projects/`; initial scan + 5 min periodic |
| Integration management | ✅ | Global Stop Hook (`~/.claude/settings.json`) + per-project Playwright MCP + Skills; idempotent `_station_managed` marker |
| Hook receiver | ✅ | `/api/hook/notify` + `X-Station-Token` + cwd filtering |
| Realtime push | ✅ | WebSocket `/ws` delivers 14 event types (task / worker / email / audit / integration / project) |
| CLI daemon | ✅ | `claude-station start/stop/status/logs/restart` |
| Authentication | ✅ | Single bcrypt-hashed password + HttpOnly Cookie + 5 failures → 10-minute lockout |
| Two-role email accounts | ✅ | `StationMailAccount` (SMTP/IMAP login) vs `UserMailAccount` (ALLOWED_SENDER + notification target) |

---

## How the Email Loop Works

```
iPhone / Mac Mail
  ↓  you write, include reply_token in body
Station IMAP (imapflow, IDLE + 60s fallback poll + exp-backoff reconnect)
  ↓  mailparser extracts subject / from / body
handleIncomingMail()
  ├─ sender whitelist  → UserMailAccount.address match?
  ├─ reply_token       → body contains it?
  ├─ dangerous keyword → rm -rf / DROP TABLE / etc.
  └─ LLM classifier    → {taskType, urgency, projectHint, title, cleanedPrompt}
  ↓
task_type = new_task → create pending task
task_type = rerun    → find parent via subject [Task #xxxxxx], create rerun
task_type = question → send status reply email, no task
  ↓
ProjectWorker picks it up
  ↓  spawns `claude -p <prompt> --permission-mode bypassPermissions`
  ↓  cwd = project path, STATION_TASK_ID injected as env
Claude runs, ends with <mail-body>HTML</mail-body>
  ↓
Station detects <mail-body> → sends HTML report email, skips Done template
  ↓
Your inbox receives a styled report
```

---

## `<mail-body>` Convention

Include this in your prompt when you want the output delivered as an email:

```text
... do X, Y, Z ...

Wrap the final HTML in <mail-body>...</mail-body> as the last part of your reply.
Station recognises this marker and sends the HTML as the email body.
```

ProjectWorker scans stdout on completion, extracts the HTML block with
`<mail-body>([\s\S]*?)</mail-body>`, calls `EmailService.sendTaskNotification` with
`bodyHtml`, and **suppresses the default Done template** so you don't get two mails.

---

## PRD Cross-Reference

Full architecture: [`docs/ClaudeCodeStation-PRD.md`](./docs/ClaudeCodeStation-PRD.md) v0.3.1.
Recent patch-to-PRD alignment: [`docs/session-2026-04-20-patch-alignment.md`](./docs/session-2026-04-20-patch-alignment.md).

| PRD section | Implementation |
|---|---|
| §2 Architecture | `backend/src/app.ts` (bootstrap) + `frontend/src/App.vue` |
| §3 Data model | `backend/src/db/migrations/001_initial.sql` |
| §4 Task scheduling | `backend/src/services/ProjectWorker.ts` + `TaskWorkerPool.ts` |
| §5 LLM classifier | `backend/src/infra/anthropicClient.ts` (real + mock) |
| §6 Notification policy | `backend/src/services/EmailService.ts` + `EmailDigester.ts` |
| §6.5 Two-role accounts | `packages/shared-types/src/settings.ts` (`StationMailAccount` + `UserMailAccount`) |
| §7 Project discovery | `backend/src/services/ProjectDiscoveryService.ts` |
| §8 Integration | `backend/src/services/ProjectIntegrationService.ts` |
| §9 API | `backend/src/routes/*.ts` |
| §11 Security | `backend/src/middleware/auth.ts` + `errorHandler.ts` |
| §12 Deployment | `backend/src/cli.ts` (daemon) |

---

## Development Workflow

```bash
# Repo-wide type check
yarn type-check

# Backend tests (unit + integration)
yarn workspace cc-station-backend test

# Frontend production build
yarn workspace cc-station-frontend build

# Backend production build (tsup single-file bin)
yarn workspace cc-station-backend build
```

**Adding a new field:**

- Entity shape → edit `packages/shared-types/src/*.ts` (frontend + backend sync automatically).
- DB schema → add `backend/src/db/migrations/002_*.sql`; the migration runner picks up new files by version prefix.

---

## Troubleshooting

**`yarn install` fails with "Couldn't find package is-glob..."**
Transient network hiccup. Retry with `yarn install --network-timeout 120000`.

**`better-sqlite3` compile fails**
macOS: `xcode-select --install`. Linux: `apt install build-essential`. Node 22+ required.

**What's the default password?**
When `.env` has no `STATION_ADMIN_PASSWORD_HASH`, the password is `cc-station`. Must change for production.
Generate a hash: `node -e "console.log(require('bcrypt').hashSync('your-password', 10))"`.

**Hook never fires**
`~/.claude/settings.json` must have a Stop hook entry with `_station_managed: true`. Station auto-injects it on startup. If something overwrote it, hit "Reinstall global hook" in the UI's Integration panel.

**How to trigger "inbound" in mock mode?**

```bash
curl -X POST http://127.0.0.1:5175/api/system/dev/inject-email \
  -H "Content-Type: application/json" \
  -b /tmp/session.cookie \
  -d '{"from":"you@personal.com","subject":"Urgent: fix login","bodyText":"fix a bug\ncc-station-token-xxx"}'
```

The body must contain the reply token (default `cc-station-token-*`, check the Settings page).

**163 IMAP keeps disconnecting every minute**
163's IDLE has a ~60s server-side timeout — not a bug. The IMAP client auto-reconnects with exponential backoff; a local `processedUids` set prevents duplicate handling when 163 doesn't honor the `\Seen` flag.

**Frontend shows zeros after login / doesn't refresh on new mail**
Hard refresh (`Cmd+Shift+R`). If you still see zeros, your session cookie may be stale — go to `/login` and sign in again. If new mails don't appear live, check DevTools Console for `[ws] error` — make sure `vite.config.ts` has the `/ws` proxy with `ws: true`.

---

## License

MIT (planned; the root `package.json` has no `license` field yet).
