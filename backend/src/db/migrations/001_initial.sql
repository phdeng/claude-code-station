-- Claude Code Station · Schema v1 · 基于 PRD §3.2
-- 所有时间戳 INTEGER Unix 毫秒;id 统一 TEXT(nanoid)。

-- ─── 项目表 ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS projects (
  id                        TEXT PRIMARY KEY,
  path                      TEXT NOT NULL UNIQUE,
  name                      TEXT NOT NULL,
  claude_project_dir        TEXT NOT NULL UNIQUE,
  status                    TEXT NOT NULL,   -- 'active' | 'missing' | 'path_unresolved'
  color                     TEXT NOT NULL,
  tags                      TEXT NOT NULL,   -- JSON array
  description               TEXT,
  session_count             INTEGER NOT NULL DEFAULT 0,
  last_claude_activity_at   INTEGER,
  worker_enabled            INTEGER NOT NULL DEFAULT 1,
  integration_enabled       INTEGER NOT NULL DEFAULT 0,
  integration_version       TEXT,
  integration_installed_at  INTEGER,
  integration_last_checked_at INTEGER,
  integration_conflicts     TEXT,            -- JSON
  discovered_at             INTEGER NOT NULL,
  updated_at                INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_path ON projects(path);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

-- ─── 任务表 ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tasks (
  id                    TEXT PRIMARY KEY,
  title                 TEXT NOT NULL,
  prompt                TEXT NOT NULL,
  project_id            TEXT NOT NULL,
  status                TEXT NOT NULL,       -- pending | running | done | failed | cancelled
  urgency               TEXT NOT NULL DEFAULT 'normal',
  source                TEXT NOT NULL,       -- ui | email | rerun
  source_email_id       TEXT,
  parent_task_id        TEXT,
  llm_classification    TEXT,                -- JSON from Haiku
  llm_overridden_at     INTEGER,
  worker_pid            INTEGER,
  started_at            INTEGER,
  completed_at          INTEGER,
  exit_code             INTEGER,
  error                 TEXT,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL,
  deleted_at            INTEGER,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (parent_task_id) REFERENCES tasks(id)
);
-- Worker 取任务索引(见 PRD §4.2)
CREATE INDEX IF NOT EXISTS idx_tasks_worker_pick
  ON tasks(project_id, status, urgency, created_at)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status) WHERE deleted_at IS NULL;

-- ─── 对话记录表 ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS turns (
  id                TEXT PRIMARY KEY,
  session_id        TEXT NOT NULL,
  task_id           TEXT,
  text              TEXT NOT NULL,
  transcript_path   TEXT,
  created_at        INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_turns_task ON turns(task_id);
CREATE INDEX IF NOT EXISTS idx_turns_session ON turns(session_id);

-- ─── 截图表 ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS screenshots (
  id          TEXT PRIMARY KEY,
  turn_id     TEXT NOT NULL,
  file_path   TEXT NOT NULL,
  file_size   INTEGER,
  mime_type   TEXT,
  created_at  INTEGER NOT NULL,
  FOREIGN KEY (turn_id) REFERENCES turns(id) ON DELETE CASCADE
);

-- ─── 邮件表 · outbound 强约束(见计划) ────────────────────────────
CREATE TABLE IF NOT EXISTS emails (
  id                TEXT PRIMARY KEY,
  direction         TEXT NOT NULL,           -- 'inbound' | 'outbound'
  project_id        TEXT,                    -- outbound 必填(CHECK)
  task_id           TEXT,                    -- outbound 单任务通知必填
  digest_task_ids   TEXT,                    -- outbound digest 场景:JSON array
  turn_id           TEXT,
  from_addr         TEXT NOT NULL,
  to_addr           TEXT NOT NULL,
  subject           TEXT NOT NULL,
  body_text         TEXT,
  body_html         TEXT,
  imap_uid          TEXT UNIQUE,             -- IMAP uid 去重
  smtp_status       TEXT,                    -- 'queued' | 'sent' | 'failed'
  error             TEXT,
  attachments       TEXT,                    -- JSON
  classification    TEXT,                    -- JSON,LLM 分类结果(仅 inbound)
  created_at        INTEGER NOT NULL,
  sent_at           INTEGER,
  deleted_at        INTEGER,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (task_id) REFERENCES tasks(id),
  FOREIGN KEY (turn_id) REFERENCES turns(id),
  CHECK (
    direction = 'inbound' OR
    (project_id IS NOT NULL AND (task_id IS NOT NULL OR digest_task_ids IS NOT NULL))
  )
);
CREATE INDEX IF NOT EXISTS idx_emails_direction_created ON emails(direction, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emails_project ON emails(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_emails_task ON emails(task_id);

-- ─── 任务日志表(高频写) ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS task_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     TEXT NOT NULL,
  stream      TEXT NOT NULL,               -- 'stdout' | 'stderr'
  content     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_logs_task_time ON task_logs(task_id, created_at);

-- ─── 配置表(单 JSON blob 模式,足够 MVP) ─────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  key          TEXT PRIMARY KEY,
  value        TEXT NOT NULL,              -- JSON
  category     TEXT NOT NULL,              -- 'email' | 'security' | 'behavior' | 'system' | 'root'
  updated_at   INTEGER NOT NULL
);

-- ─── 审计日志 ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY,
  event       TEXT NOT NULL,
  detail      TEXT,                         -- JSON
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_event ON audit_log(event);

-- ─── Web UI 登录 session ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS auth_sessions (
  token         TEXT PRIMARY KEY,
  expires_at    INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  last_used_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);
