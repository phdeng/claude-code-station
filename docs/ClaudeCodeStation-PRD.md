# Claude Code Station — 架构设计 PRD

> **版本**:0.3.1
> **发布日期**:2026-04-19
> **状态**:设计定稿,待进入实现阶段
> **文档定位**:把 Claude Code 从"命令行工具"升级为"个人远程协作工作站"

---

## 版本历史

| 版本 | 日期 | 主要变更 | 状态 |
|---|---|---|---|
| 0.1 | 2026-04-17 | 初版架构:JobQueue + MCP 签收思路 | 已过时 |
| 0.2 | 2026-04-17 | 升级为 Worker Spawn + LLM 邮件分类 | 合并到 0.3 |
| 0.2.1 | 2026-04-17 | 增补项目管理(严格模式,基于 Claude Code 已知目录) | 合并到 0.3 |
| 0.2.2 | 2026-04-17 | 增补集成管理(全局 Hook + 项目级 MCP/Skill) | 合并到 0.3 |
| 0.3 | 2026-04-17 | 整合所有补丁为完整 PRD | 合并到 0.3.1 |
| 0.3.1 | 2026-04-19 | 明确邮件双角色账号(§6.5 新增,§3.2.7 展开邮件字段结构) | **当前** |

---

## 目录

- [1. 产品概述](#1-产品概述)
  - [1.1 项目背景](#11-项目背景)
  - [1.2 目标用户](#12-目标用户)
  - [1.3 核心用户旅程](#13-核心用户旅程)
  - [1.4 产品定位与边界](#14-产品定位与边界)
  - [1.5 关键设计哲学](#15-关键设计哲学)
- [2. 整体架构](#2-整体架构)
  - [2.1 进程模型](#21-进程模型)
  - [2.2 系统架构图](#22-系统架构图)
  - [2.3 核心数据流](#23-核心数据流)
  - [2.4 并发模型](#24-并发模型)
- [3. 数据模型](#3-数据模型)
  - [3.1 设计原则](#31-设计原则)
  - [3.2 核心表结构](#32-核心表结构)
  - [3.3 表关系图](#33-表关系图)
- [4. 任务池与 Worker 调度](#4-任务池与-worker-调度)
- [5. LLM 分类 + 两路聊天](#5-llm-邮件分类)
  - [5.6 微信浅聊天](#56-微信浅聊天chatreply)
  - [5.7 微信深聊天](#57-微信深聊天deepchatreply--只读-claude-code)
- [6. 通知策略](#6-通知策略)
- [7. 项目发现与管理](#7-项目发现与管理)
- [8. 项目集成管理](#8-项目集成管理)
- [9. API 设计](#9-api-设计)
- [10. 前端设计](#10-前端设计)
- [11. 安全设计](#11-安全设计)
- [12. 部署与运行](#12-部署与运行)
- [13. 实施计划](#13-实施计划)
- [14. 风险与应对](#14-风险与应对)
- [15. 待定问题与默认决策](#15-待定问题与默认决策)
- [附录 A:核心代码片段](#附录-a核心代码片段)
- [附录 B:完整目录结构](#附录-b完整目录结构)

---

## 1. 产品概述

### 1.1 项目背景

Claude Code 是 Anthropic 提供的命令行 AI 编程助手,用户通常在终端里与它交互。这种模式在本地办公场景下高效好用,但存在两个明显的局限:

- **远程协作难**:用户出差或在家时,无法指挥办公室 PC 上正在跑的 Claude Code
- **任务编排弱**:Claude Code 本身不记录用户的需求池,用户需要手动串联多个任务,缺少状态追踪、优先级管理和并发调度

Claude Code Station(下文简称 **Station**)通过一个本地 Web 应用,为 Claude Code 添加任务池、邮件远程操控、自动截图报告、多项目并发等能力,把它从"单机命令行工具"升级为"个人远程工作站"。

### 1.2 目标用户

- 个人开发者,使用 Claude Code 在多个项目间切换工作
- 需要远程办公或在通勤路上指挥 Claude Code 继续干活的用户
- 希望把零散需求集中管理、异步执行、批量审阅的用户

### 1.3 核心用户旅程

一个典型的远程办公工作日:

1. 早上 9:00,用户在办公室打开 Station Web UI,在"任务"页录入一条需求:"给登录页加忘记密码功能",选择目标项目,点"创建"
2. Station 后端自动启动一个 Worker,spawn 一个 `claude` 子进程执行任务
3. 用户锁屏出门通勤
4. 9:30,用户在地铁上收到邮件通知"任务 #1 已完成",附带页面截图
5. 9:35,用户邮件回复"按钮颜色改成蓝色,加圆角"
6. Station IMAP 轮询收到邮件 → LLM (Claude Haiku) 自动分析内容 → 归类为 "rerun" 类型 → 创建新任务插入队列
7. 9:40,用户收到"任务 #2 开始"的邮件
8. 9:45,"任务 #2 已完成",新截图随邮件送达
9. 整个过程用户没有触碰键盘,仅凭邮件完成对 Claude Code 的指挥

### 1.4 产品定位与边界

#### Station 做什么

- **任务池管理**:集中录入需求、追踪状态、设置优先级
- **Worker 调度**:按项目并发 spawn Claude Code 子进程,自动消化任务
- **邮件双向通信**:收件自动创建任务,完成自动发邮件通知
- **智能分级**:LLM 自动判断邮件紧急度,决定插队或追加
- **项目集成**:自动配置受管项目的 Hook、MCP、Skill
- **实时观测**:Web UI 实时展示任务状态、执行日志、截图

#### Station 不做什么

- 不做多用户 SaaS 或团队协作:单机单用户,数据完全本地
- 不做 Claude Code 替代品:Claude Code 仍在命令行运行,Station 只编排和观察
- 不做代码编辑器:不内嵌 IDE,用户代码编辑仍在原编辑器
- 不托管长驻 CLI 进程:采用 Worker Spawn 模型,每个任务独立子进程
- 不做云端同步:数据完全本地 SQLite,不依赖任何云服务

### 1.5 关键设计哲学

- **对齐真实源**:"项目"的定义完全对齐 Claude Code 自己的认知(`~/.claude/projects/`),不做独立登记
- **Unix 哲学**:组件各司其职 —— Station 管任务池,Worker 管执行,Claude Code 只负责单任务
- **默认安全**:所有远程触发都经过多层验证(邮箱白名单、Token 校验、LLM 分级、危险词拦截)
- **优雅降级**:Station 挂了 Hook 静默失败,不阻断 Claude Code;端口冲突、配置丢失都能恢复
- **透明操作**:Station 自动修改用户配置前会提示,所有修改可一键回滚

---

## 2. 整体架构

### 2.1 进程模型

Station 是一个 Node.js 后端进程,内部通过 EventEmitter 和 async 异步循环组织多个模块,不拆分微服务、不依赖外部队列(Redis/MQ),对个人单机工具来说这种简洁性是优势。

外部进程只有一个:`claude` 子进程 —— 由 Worker 按需 spawn,任务完成即退出。

### 2.2 系统架构图

```
┌────────────────────────────────────────────────────────────┐
│ 浏览器 (localhost:5175)                                    │
│ ┌────────────────────────────────────────────────────────┐ │
│ │ Vue 3 SPA                                              │ │
│ │ - 仪表盘 / 任务 / 会话 / 邮件 / 项目 / 设置            │ │
│ │ - Pinia 状态管理 + WebSocket 实时推送                  │ │
│ └────────────────────────────────────────────────────────┘ │
└─────────────┬──────────────────────┬───────────────────────┘
              │ REST /api/*         │ WS /ws
              ▼                      ▼
┌────────────────────────────────────────────────────────────┐
│ Node.js / Fastify 后端 (:5175)                             │
│                                                             │
│ ┌─ Web 层 ─────────────────────────────────────────┐      │
│ │ REST 路由 / WebSocket / 认证 / 静态文件服务      │      │
│ └──────────────────┬───────────────────────────────┘      │
│                    ▼                                        │
│ ┌─ Service 层 ────────────────────────────────────┐       │
│ │ TaskService / ProjectIntegrationService         │       │
│ │ LLMClassifier / IMAPPoller / EmailService       │       │
│ │ TaskWorkerPool / ProjectDiscoveryService        │       │
│ │ AuthService / SettingsService / HookReceiver    │       │
│ └──────────────────┬───────────────────────────────┘      │
│                    ▼                                        │
│ ┌─ Infrastructure 层 ─────────────────────────────┐       │
│ │ SQLite (better-sqlite3) / EventBus / Logger     │       │
│ │ IMAP/SMTP 客户端 / spawnClaude                  │       │
│ └──────────────────┬───────────────────────────────┘      │
└────────┬───────────┬───────────────┬──────────────────────┘
         │           │               │
         │ spawn     │ IMAP/SMTP     │ HTTP POST (from Hook)
         ▼           ▼               │
┌─────────────┐ ┌──────────────┐    │
│ claude 子进程│ │ Gmail (专属) │    │
└─────────────┘ └──────────────┘    │
                                     │
┌────────────────────────────────────┴─────────────────────┐
│ Claude Code (在受管项目目录)                              │
│ Stop Hook → POST http://localhost:5175/api/hook/notify   │
└──────────────────────────────────────────────────────────┘
```

### 2.3 核心数据流

#### 2.3.1 任务创建与执行(完整闭环)

```
用户(邮件/UI)
    ↓
[Station 接收]
    ↓
邮件:LLM 分类 → 分级 → 找项目 → 创建任务
UI:  直接写入 tasks 表
    ↓
[任务池] pending 状态,按 (urgency, created_at) 排序
    ↓
[ProjectWorker (后台循环)]
   每 5 秒查询自己项目的下一个 pending 任务
   取到后:
     1. UPDATE status='running', worker_pid=...  (原子)
     2. 发"任务开始"邮件
     3. spawn claude -p "<prompt>" --cwd <project.path>
        (注入环境变量 STATION_TASK_ID)
     4. 订阅子进程 stdout → task_logs 表
     5. 等待 exit
    ↓
[子进程执行]
    Claude 自己工作,通过 Skill 提示在最后输出 [SHOT: ...]
    Stop hook 触发 notify.js
      → POST /api/hook/notify
      → 后端保存 turn + screenshot 到 DB
      → WebSocket 广播 turn:new
    子进程 exit(code=0)
    ↓
[Worker]
   判断 exit code:
     0 → status='done',发"任务完成"邮件(含截图附件)
     非 0 → status='failed',发失败通知
   循环回到第一步,取下一个任务
```

#### 2.3.2 邮件分类与路由

```
[IMAP Poller(每 30 秒)]
    ↓
拉取 UNSEEN 邮件
    ↓
安全检查:
    1. From 必须 == ALLOWED_SENDER
    2. Body 必须含 REPLY_TOKEN
    3. Body 不得含 DANGEROUS_KEYWORDS
    ↓
[LLM Classifier (Claude Haiku)]
输入:邮件正文 + 已知项目列表 + 最近 5 任务上下文
输出:{urgency, project_hint, task_type, title, cleaned_prompt}
    ↓
task_type 分发:
    question → 生成状态回复邮件,不建任务
    new_task  → 创建 pending 任务,urgency 插队或尾附
    rerun     → 找到原任务,创建 parent_task_id 继承的新任务
    ambiguous → 进入"收件箱项目",UI 里人工处理
```

### 2.4 并发模型

Station 的并发设计遵循三条硬规则:

1. **每项目一个 Worker**。Worker 是 Node.js 的 async 循环,不是 OS 进程。每个 Worker 独立消化自己项目的队列。
2. **全局槽位上限**。默认 `min(3, cpuCores - 1)`,通过设置可调整。超过槽位数的 Worker 即使有任务也会等待。
3. **项目内严格串行**。同一项目同一时刻只跑一个 Claude 子进程,避免文件冲突。

| 场景 | 行为 |
|---|---|
| 项目 A 有 5 个任务,项目 B 有 2 个任务 | A 和 B 的 Worker 并发运行,各自顺序消化 |
| 项目 A 当前任务未完成,又来新任务 | 新任务排队,等 A 的 Worker 完成当前才取 |
| 紧急任务到达项目 A,A 正在跑任务 X | X 不中断,队首插入紧急任务,X 完成后立即执行 |
| 3 个项目都想运行,但槽位只有 2 | 第 3 个 Worker 等空闲槽位释放 |

---
## 3. 数据模型

### 3.1 设计原则

- 尽量规范化,但不过度 — 本地单机查询模式可预测,3NF 够用
- 时间戳统一用 `INTEGER` 存 Unix 毫秒,比 TEXT/DATETIME 更小更快
- 敏感表(tasks / emails)使用软删除 `deleted_at`,历史可恢复
- 外键约束开启,防止孤儿数据
- 所有表都有 `id` / `created_at` / `updated_at` 三件套

### 3.2 核心表结构

#### 3.2.1 projects 项目表

projects 表完全对齐 Claude Code 已知的目录(`~/.claude/projects/`),由 `ProjectDiscoveryService` 定期同步。用户不能在 Station 里凭空创建项目。

```sql
CREATE TABLE projects (
  id                          INTEGER PRIMARY KEY AUTOINCREMENT,
  path                        TEXT NOT NULL UNIQUE,
  name                        TEXT NOT NULL,
  claude_project_dir          TEXT NOT NULL UNIQUE,
  status                      TEXT NOT NULL,
    -- 'active' | 'missing' | 'path_unresolved'
  color                       TEXT,
  tags                        TEXT,         -- JSON array
  description                 TEXT,         -- 用户备注,给 LLM 做 project_hint 参考
  discovered_at               INTEGER NOT NULL,
  last_claude_activity_at     INTEGER,
  last_scanned_at             INTEGER NOT NULL,
  worker_enabled              INTEGER NOT NULL DEFAULT 1,
  integration_enabled         INTEGER NOT NULL DEFAULT 0,
  integration_version         TEXT,
  integration_installed_at    INTEGER,
  integration_last_checked_at INTEGER,
  integration_conflicts       TEXT,         -- JSON
  created_at                  INTEGER NOT NULL,
  updated_at                  INTEGER NOT NULL
);
```

#### 3.2.2 tasks 任务表

任务池的核心表,承载整个任务生命周期。

```sql
CREATE TABLE tasks (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  title               TEXT NOT NULL,
  prompt              TEXT NOT NULL,      -- 发给 Claude 的最终指令
  project_id          INTEGER NOT NULL,
  status              TEXT NOT NULL,
    -- 'pending' | 'running' | 'done' | 'failed' | 'cancelled'
  urgency             TEXT NOT NULL DEFAULT 'normal',
    -- 'urgent' | 'normal'
  source              TEXT NOT NULL,
    -- 'ui' | 'email' | 'rerun'
  source_email_id     INTEGER,
  parent_task_id      INTEGER,            -- 打回重做时的原任务
  llm_classification  TEXT,               -- JSON (Haiku 返回)
  llm_overridden_at   INTEGER,            -- 用户覆盖 LLM 判断的时间
  worker_pid          INTEGER,            -- 当前执行它的 Station 进程 PID
  started_at          INTEGER,
  completed_at        INTEGER,
  exit_code           INTEGER,
  error               TEXT,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  deleted_at          INTEGER,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (source_email_id) REFERENCES emails(id),
  FOREIGN KEY (parent_task_id) REFERENCES tasks(id)
);

-- 关键索引(Worker 取任务用)
CREATE INDEX idx_tasks_worker_pick
  ON tasks(project_id, status, urgency, created_at)
  WHERE status = 'pending' AND deleted_at IS NULL;
```

#### 3.2.3 turns 响应记录表

每次 Claude 的响应(一次 Stop hook 触发 = 一个 turn)。

```sql
CREATE TABLE turns (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id      TEXT NOT NULL,
  task_id         INTEGER,
  text            TEXT NOT NULL,
  transcript_path TEXT,
  created_at      INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id)
);
```

#### 3.2.4 screenshots 截图表

```sql
CREATE TABLE screenshots (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  turn_id    INTEGER NOT NULL,
  file_path  TEXT NOT NULL,       -- 绝对路径,不拷贝文件
  file_size  INTEGER,
  mime_type  TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (turn_id) REFERENCES turns(id) ON DELETE CASCADE
);
```

#### 3.2.5 emails 邮件流水表

```sql
CREATE TABLE emails (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  direction   TEXT NOT NULL,       -- 'inbound' | 'outbound'
  task_id     INTEGER,
  turn_id     INTEGER,
  from_addr   TEXT NOT NULL,
  to_addr     TEXT NOT NULL,
  subject     TEXT NOT NULL,
  body_text   TEXT,
  body_html   TEXT,
  imap_uid    TEXT UNIQUE,         -- 去重用
  smtp_status TEXT,                -- 'queued' | 'sent' | 'failed'
  error       TEXT,
  attachments TEXT,                -- JSON
  classification TEXT,             -- LLM 分类结果 (仅 inbound)
  created_at  INTEGER NOT NULL,
  sent_at     INTEGER,
  deleted_at  INTEGER
);
```

#### 3.2.6 task_logs 任务执行日志表

高频写入表,用于保存子进程 stdout/stderr。实际实现要做批量 flush。

```sql
CREATE TABLE task_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL,
  stream     TEXT NOT NULL,       -- 'stdout' | 'stderr'
  content    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
```

#### 3.2.7 settings 配置表

行为配置,UI 可改。敏感凭证(SMTP/IMAP 密码)**不在这里**,在 `.env`。

```sql
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,       -- 统一存 JSON 字符串
  category   TEXT NOT NULL,       -- 'email' / 'security' / 'behavior' / 'system'
  updated_at INTEGER NOT NULL
);

-- ─── 邮件账号(两个角色 —— 详见 §6.5)──────────────────────────
-- email.station.display_name           Station 发件展示名,如 "Claude Code Station"
-- email.station.address                 Station 专属账号地址,如 "station@yourbox.com"
-- email.station.smtp_host / smtp_port   SMTP 服务器
-- email.station.imap_host / imap_port   IMAP 服务器
-- email.station.poll_interval_seconds   IMAP 轮询间隔,默认 30s
-- email.user.display_name               用户展示名,通知邮件的收件人名
-- email.user.address                    ALLOWED_SENDER —— 唯一允许的发件人 & 唯一通知收件人
-- email.reply_token                     随机生成,入件正文必须包含(二次防伪)
-- 注 · SMTP/IMAP 密码在 .env:STATION_SMTP_PASSWORD / STATION_IMAP_PASSWORD

-- ─── 安全 ──────────────────────────────────────────────────
-- security.dangerous_keywords           JSON array,正则黑名单
-- security.bind_host                    '127.0.0.1' | '0.0.0.0'
-- security.max_login_attempts           5
-- security.session_lifetime_hours       24

-- ─── 行为 ──────────────────────────────────────────────────
-- behavior.max_concurrent_jobs          默认 min(3, cores-1)
-- behavior.task_timeout_minutes         30
-- behavior.debounce_seconds             180
-- behavior.digest_window_minutes        5
-- behavior.project_scan_interval_seconds  300

-- ─── 系统 ──────────────────────────────────────────────────
-- system.version / system.data_dir / system.auto_start
```

#### 3.2.8 audit_log 审计日志表

```sql
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event      TEXT NOT NULL,
    -- 'auth.login_failed' / 'email.rejected' / 'hook.ignored' /
    -- 'project.discovered' / 'integration.enabled' / 'job.spawned' 等
  detail     TEXT,              -- JSON
  created_at INTEGER NOT NULL
);
```

#### 3.2.9 auth_sessions Web UI 登录会话表

```sql
CREATE TABLE auth_sessions (
  token        TEXT PRIMARY KEY,
  expires_at   INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
```

### 3.3 表关系图

```
projects (1) ───┬─── (N) tasks ───(1)─── (N) turns ───(1)─── (N) screenshots
                │
                └─── (N) emails (外键 task_id 可空)

settings       — 独立,存配置键值对
audit_log      — 独立,append-only 审计流
auth_sessions  — 独立,Web UI 登录 token
```

---

## 4. 任务池与 Worker 调度

### 4.1 任务状态机

```
          ┌──────────────┐
   创建   │   pending    │   (排队中)
  ───────▶               │
          └──────┬───────┘
                 │ Worker 取任务(原子)
                 ▼
          ┌──────────────┐
          │   running    │   (执行中)
          │ worker_pid=? │
          └──────┬───────┘
                 │
      ┌──────────┼────────────┐
      │          │            │
      ▼          ▼            ▼
  ┌──────┐  ┌────────┐  ┌──────────┐
  │ done │  │ failed │  │ cancelled│
  └──┬───┘  └────────┘  └──────────┘
     │
     │ 用户打回(邮件或 UI)
     ▼
  ┌────────────┐
  │  新 task   │  parent_task_id = 原 task.id
  │ status=    │  prompt = "反馈\n\n原任务: ...\n完成情况: ..."
  │ 'pending'  │  urgency = 'urgent' (默认)
  └────────────┘
```

状态不可逆:`done`/`failed`/`cancelled` 一旦到达,不能回到 `pending`。如需"重做",创建一个关联 `parent_task_id` 的新任务。

### 4.2 优先级与队列规则

Worker 取下一个任务的 SQL:

```sql
SELECT * FROM tasks
WHERE status = 'pending'
  AND project_id = ?
  AND deleted_at IS NULL
ORDER BY
  CASE urgency WHEN 'urgent' THEN 0 ELSE 1 END,  -- 紧急优先
  created_at ASC                                   -- 同级别 FIFO
LIMIT 1;
```

#### 4.2.1 紧急任务行为

- **不中断当前任务** — 正在跑的任务继续执行,完成后 Worker 首先取紧急任务
- **立即通知用户** — 发"紧急任务插队"邮件,告诉用户下一个会先做这个
- 中断的代价太大:Claude 跑到一半被 kill 会留下半修改的文件,问题更多

### 4.3 ProjectWorker 实现

每个项目一个 Worker 实例(Node.js async 循环,非 OS 进程):

```typescript
class ProjectWorker {
  async run() {
    while (!this.stopped) {
      const task = this.getNextTask();
      if (!task) {
        await sleep(5000);  // 队列空,5s 后再看
        continue;
      }
      await this.acquireGlobalSlot();
      try {
        await this.executeTask(task);
      } finally {
        this.releaseGlobalSlot();
      }
    }
  }

  async executeTask(task) {
    // 1. 原子占坑
    const claimed = db.prepare(`
      UPDATE tasks SET status='running', started_at=?, worker_pid=?
      WHERE id=? AND status='pending'
    `).run(Date.now(), process.pid, task.id);
    if (claimed.changes === 0) return;  // 被其他流程抢走

    // 2. 发"开始"通知
    emailService.notifyTaskStart(task);

    // 3. spawn claude -p <prompt>
    const child = spawn(CLAUDE_BIN, ['-p', task.prompt], {
      cwd: project.path,
      env: {
        ...process.env,
        STATION_TASK_ID: String(task.id)  // hook 通过此识别任务
      },
    });

    // 4. 订阅 stdout 到 task_logs
    pipeLogs(child, task.id);

    // 5. 等待退出(超时强制 kill)
    const exitCode = await waitForExit(child, CLAUDE_TIMEOUT);

    // 6. 根据退出码标记
    if (exitCode === 0) {
      markDone(task.id);
      emailService.notifyTaskDone(task.id);
    } else {
      markFailed(task.id, `exit ${exitCode}`);
      emailService.notifyTaskFailed(task.id);
    }
  }
}
```

### 4.4 全局并发槽位控制

防止同时起太多 Claude 进程触发 API rate limit 或 OOM:

```typescript
class TaskWorkerPool {
  constructor() {
    this.workers = new Map();       // projectId -> Worker
    this.runningSlots = new Set();  // projectId of running
    this.maxSlots = settings.max_concurrent_jobs;  // 默认 min(3, cores-1)
  }

  async acquireGlobalSlot(projectId) {
    while (this.runningSlots.size >= this.maxSlots) {
      await sleep(1000);
      if (this.stopped) return false;
    }
    this.runningSlots.add(projectId);
    return true;
  }

  releaseGlobalSlot(projectId) {
    this.runningSlots.delete(projectId);
  }
}
```

### 4.5 崩溃恢复

Station 重启时会发现 tasks 表里有 `status=running` 但进程已不存在的条目,启动时一次性修复:

```typescript
// startup.ts
db.prepare(`
  UPDATE tasks SET
    status = 'failed',
    error = 'station_restarted',
    completed_at = ?
  WHERE status = 'running'
`).run(Date.now());
```

> ℹ️ 生产级的实现还应检测 `worker_pid` 是否仍是当前进程。跨进程 PID 可能复用,所以最稳妥的判断是 `status=running AND worker_pid != process.pid`。

---

## 5. LLM 邮件分类

### 5.1 目标与模型选型

邮件是远程办公的主入口,用户自然语言描述任务,Station 需要自动判断:

- **紧急度**(urgent / normal)— 决定插队还是尾附
- **目标项目**(project_hint)— 决定哪个 Worker 接
- **任务类型**(new_task / rerun / question / deep_question / ambiguous)— 决定走哪条处理路径

> 分类器同时服务**邮件**和**微信通道**(阶段 6 追加),两路共用 schema。`deep_question` 是微信通道引入的新意图 —— 用户在问"项目里有啥规划 / 架构怎么做的 / 某个文件写了啥"之类需要**读项目内文档**才能回答的问题,区别于能直接查 DB 的 `question`(如"做完了吗")。邮件目前暂未实现 `deep_question` 分支(退回 `question` 行为),微信走专用的只读 `claude -p`(见 §5.7)。

使用 **Claude Haiku 4.5** 做分类,理由:

- 便宜快准:分类任务不需要 Opus 级别的智能
- 延迟低:用户期望几秒内收到"任务已入队"的回执
- 结构化输出稳定:Haiku 对 JSON schema 约束遵循度足够

### 5.2 分类输出 Schema

```json
{
  "urgency": "urgent" | "normal",
  "project_hint": "my-app" | null,
  "task_type": "new_task" | "rerun" | "question" | "deep_question" | "ambiguous",
  "title": "≤40 中文字符的简短标题",
  "cleaned_prompt": "清理过的任务描述,直接发给 Claude Code 用",
  "reasoning": "一两句话说明为什么这么判"
}
```

### 5.3 分类 Prompt 模板

```
You are a task classifier for a remote Claude Code workstation.

Given the email body below, produce a JSON object.

Classification rules:

1. urgency:
   - "urgent" if body contains 紧急/urgent/asap/马上/立刻/优先,
     OR describes a production bug, security issue, or blocking other work.
   - "normal" otherwise.

2. project_hint: match against known projects:
   {projects_list_with_descriptions_and_tags}
   Return null if unclear.

3. task_type:
   - "rerun" if body references a recent task
     (e.g. "颜色再改一下", "之前那个...")
   - "question" if asking **status only** (DB 可答)
     (e.g. "做完了吗?", "在线吗?", "最近任务啥情况")
   - "deep_question" if asking about project **content / design / docs / plans / architecture**
     (e.g. "看看 X 项目有哪些规划", "架构怎么设计的", "PRD 写了啥",
          "读一下 README 说说看") — 需要读项目内 CLAUDE.md / docs/* / .claude/memory/ 才能回答
   - "new_task" if describing new work
   - "ambiguous" if none of the above fits

4. title: up to 40 Chinese chars or 60 English chars.

5. cleaned_prompt: rewritten as direct instruction to a coding agent.
   Remove greetings, token markers, email artifacts.
   Preserve all technical specifics.

Respond with ONLY the JSON object, no markdown fences.

<email_body>{body}</email_body>

<recent_tasks>{recent_5_tasks_summary}</recent_tasks>
```

### 5.4 分类结果处理分支

| task_type | 邮件通道处理动作 | 微信通道处理动作 |
|---|---|---|
| `new_task` | 创建新 task,按 urgency 插队或尾附 | 先生成 3-5 步规划,等用户回「确认」才落任务池 |
| `rerun` | 找到 parent_task_id(从最近任务匹配),创建继承上下文的新任务 | 同左 |
| `question` | 不创建任务,生成状态回复邮件发回用户 | Haiku + DB context 浅回复(见 §5.6)|
| `deep_question` | 暂退回 `question` 行为(V2 再补) | `claude -p` 在项目 cwd 里只读跑,读 docs 回答(见 §5.7)|
| `ambiguous` | 创建 draft 任务,送到"收件箱项目",UI 里人工分配 | 当 `question` 处理,Haiku 直接答 |

### 5.5 失败兜底

LLM 调用可能失败(网络、API 限流、JSON 解析失败),不能因此丢任务:

```typescript
async classify(email) {
  try {
    const response = await anthropic.messages.create({ ... });
    return this.parseAndValidate(response);
  } catch (err) {
    auditLog.log('llm.classification_failed', { error: err.message });
    // 兜底分类:保守的默认值
    return {
      urgency: 'normal',
      project_hint: this.extractProjectFromSubject(email.subject),
      task_type: 'ambiguous',   // 人工复核
      title: email.subject.substring(0, 40) || '(无标题)',
      cleaned_prompt: email.body,
      reasoning: 'LLM 分类失败,默认 ambiguous 待人工处理',
    };
  }
}
```

### 5.6 微信浅聊天(chatReply)

`question` / `ambiguous` 分支下的回答路径,**不进任务池、不跑 Worker**,直接让 Haiku 基于注入的结构化 context 答。

**上下文三件套**(`WechatService.processReply` 从 repo 拼):

```ts
context = {
  projects: activeProjects.map(...),              // id / name / description / tags
  recentTasks: tasks.findAll().slice(0, 20),      // id / title / projectId / status
  stationInfo: { loggedInUserId, version },       // 机器人身份
}
```

Context 渲成 `<context><projects>...</projects>...</context>` XML-ish 片段拼到 user prompt 前(见 `buildChatUserMessage`),system prompt 里约束"只基于 context 里的数据如实答,没数据就坦白"。

**双后端并存**:
- **API 后端**(`createRealAnthropicClient`) · 走 `@anthropic-ai/sdk` + Haiku 4.5 · 快(~500ms)· 要 `ANTHROPIC_API_KEY`
- **CLI 后端**(`createClaudeCliAnthropicClient`) · 走 `claude -p` 复用 claude.ai 登录态 · 慢(~3-5s)· 零 API key 依赖
- 选择策略见 `createInfra`:显式 mock > API key 可用 > CLI 可用 > mock 兜底

**分段规则** · system prompt 教模型"长回答单独起一行 `---` 分段",Station 端 `splitForWechat()` 按 `---` + 硬 3000 字切段,加 `[i/N]` 前缀串行发出,节流 250ms/段。

### 5.7 微信深聊天(deepChatReply · 只读 Claude Code)

`deep_question` 分支的回答路径。**只在 CLI 后端实现** —— 因为 HTTP API 无文件系统访问。

**调用形态**:

```ts
spawn(CLAUDE_BIN, [
  '-p',
  '--model', 'haiku',
  '--output-format', 'text',
  '--system-prompt', DEEP_SYSTEM_FILLED_WITH_PROJECT_NAME,
  '--allowedTools', 'Read', 'Glob', 'Grep',
  '--disallowedTools', 'Bash', 'Edit', 'Write', 'Task',
                       'WebFetch', 'WebSearch', 'NotebookEdit',
  '--permission-mode', 'plan',
], {
  cwd: project.path,              // 来自 findActive() 的真实项目目录
  stdio: ['pipe', 'pipe', 'pipe'],
})
stdin.write(userText); stdin.end()
// 60s timeout
```

**安全边界**(五重锁):
1. `allowedTools` 白名单:**只开 Read / Glob / Grep**(只读)
2. `disallowedTools` 黑名单:Edit / Write / Bash / Task / WebFetch / WebSearch / NotebookEdit 全显式禁
3. `--permission-mode plan`:即便某个 allowedTools 误配,plan 模式也拦住写操作
4. `cwd` 必须来自 `findActive()` 返回的项目路径 —— 不接受任意路径
5. 60s timeout vs 任务路径 30min —— 缩小逃跑时间窗口

**失败降级** · `deepChatReply` 抛错时(API 后端不支持 / 项目 path 失效 / timeout),`WechatService.processReply` 自动 fallback 到 `chatReply` 浅回答,用户至少能拿到基于 DB context 的信息,不会裸见 500。

**System prompt 指引**:
- 明说可读 `CLAUDE.md / docs/*.md / .claude/memory/ / README / ROADMAP / PRD / CHANGELOG` 等**非代码**文档
- 明说**不**读 `.ts/.tsx/.js/.py/.go` 等代码文件(避免泄漏代码,聚焦文档问答)
- 要求回复 ≤500 字,**先结论后引用文件名**,长回答 `---` 分段

**为什么不给聊天全开 Claude Code?** —— 这是刻意 trade-off:
- 全开(bypassPermissions + 全工具 + 长 timeout)= 任务路径的语义,但聊天没有任务 ID / 没有审计闭环 / 没有工作流隔离,不适合日常问答
- 全关(现在的 shallow chat)= 快但盲
- 折中:只读 + 只 docs + 60s,既能答"规划/架构/文档"类问题,又不会被聊天触发副作用

### 5.8 审计与用户覆盖

tasks 表保存 `llm_classification` 完整 JSON,UI 里用户可展开查看"LLM 为什么这么判"。如果用户手动修改紧急度或项目,记录 `llm_overridden_at`,作为后续训练数据的采集点。

微信通道 `wechat_messages.classification` 列同样保存 inbound 分类结果(JSON),`/wechat/:id` 详情页展示 taskType / projectHint / reasoning,帮用户调试"为什么这条走了深 / 浅"。

---
## 6. 通知策略

### 6.1 通知事件矩阵

| 事件 | 邮件主题 | 默认触发 |
|---|---|---|
| 任务入队(来自邮件) | `[Task #42 Queued] <title>` | 总是 |
| 任务开始执行 | `[Task #42 Started] <title>` | 总是 |
| 任务完成 | `[Task #42 Done] <title> 📸` | 总是 |
| 任务失败 | `[Task #42 Failed] <title>` | 总是 |
| 紧急任务插队 | `[Urgent Queued] <title>` | 仅 urgent |
| 状态回复 | `[Re: ...] 状态回复` | task_type=question 时 |

### 6.2 防邮件轰炸的合并机制

用户一觉醒来收到 10 封邮件体验很糟糕。机制分三层:

#### 层 1:紧急通知直发

`urgency=urgent` 的任务相关通知立即发,不合并不延迟。

#### 层 2:普通通知汇总(5 分钟窗口)

同项目的开始/完成/失败在 5 分钟窗口内合并成一封摘要:

```
项目 my-app 过去 5 分钟进展:
✅ #42 登录页加忘记密码 — 已完成(2 张截图)
⏳ #43 修复支付 bug — 执行中
✅ #41 更新 README — 已完成

[截图附件: 前 3 张]
```

#### 层 3:首发邮件特例

第一条任务的第一次通知永远单发,否则用户没法 reply 续接。

### 6.3 邮件主题里的 Task ID

发出去的邮件主题里包含 `#<task_id>`,用户回复时主题自动带 "Re: [Task #42]",Station 用正则提取:

```typescript
const match = subject.match(/\[Task #(\d+)/);
if (match) {
  const taskId = parseInt(match[1]);
  // 这封邮件是对某个具体任务的回复 → 可能是"打回重做"
  // 送到 LLM 分类器时,附带该任务信息作为 context
}
```

### 6.4 发送容错

- SMTP 失败不阻塞任务执行
- 失败邮件入 `emails` 表 `smtp_status=failed`,UI 可看 + 手动重发
- 连续 10 次 SMTP 失败 → UI 红色告警

### 6.5 邮件账号配置(两个角色)

Station 的邮件通道涉及**两个**邮箱账号,职责不同,**必须分开配置**:

| 角色 | 关键字段 | 用途 | 存储位置 |
|---|---|---|---|
| **Station 邮箱**(技术账号) | `displayName` / `address` / `smtpHost:Port` / `smtpPassword` / `imapHost:Port` / `imapPassword` / `pollIntervalSeconds` | Station 登录 SMTP 发通知 + 登录 IMAP 轮询收指令 | 非敏感字段在 `settings.email.station.*`;两个 password 在 `.env` |
| **用户邮箱**(ALLOWED_SENDER) | `displayName` / `address` | 通知的唯一收件人;入件白名单 —— 只有此地址发来的邮件才处理 | `settings.email.user.*` |

#### 6.5.1 邮件流向

```
入件(指令)
  user.address  ──IMAP──►  station.address
       │                         │
       │                         ▼
       │                   [§11.2 四层防御]
       │                   sender 白名单 + reply_token + DANGEROUS_KEYWORDS + LLM
       │                         │
       ▼                         ▼
  出件(通知)                 [创建 task]
  station.address ──SMTP──► user.address
```

#### 6.5.2 关键原则

- **Station 不登录用户账号** — Station 只是"用户账号的远端 Bot",双方**独立凭证**
- **推荐 Station 账号是新开的专属 Gmail** — App Password 可单独吊销,出事不牵连用户日常邮箱
- **两个地址不要相同** — 同一邮箱会让 Station 发出的通知被当作"用户指令"回读,进入死循环
- **密码永不进 DB** — 仅 `.env`,首次启动向导从环境变量读取并验证
- 首次启动向导应**同时**采集两个账号,SMTP 握手 + IMAP 登录都通过才放行写入

#### 6.5.3 UI 呈现要点

设置页把两个账号做成**两张独立的卡片**(图标、徽章、文案都要区分,例如 Station 用 Server 图标 + "技术账号"徽章、用户用 User 图标 + "ALLOWED_SENDER"徽章),卡底画一个"邮件流向"提示条,把当前填写的两个地址串成闭环,避免用户混淆谁是发、谁是收。

完整字段清单见 §3.2.7 的 `email.station.*` 和 `email.user.*`。

---

## 7. 项目发现与管理

### 7.1 核心原则:严格模式

Station **不允许凭空创建项目**。"项目"的定义完全对齐 Claude Code 实际认识的目录(即 `~/.claude/projects/` 下有 session 文件的目录)。

原因:

- Claude Code 靠 session 文件识别项目,没有 session 文件就没有项目
- Station 如果登记了 Claude 从未碰过的目录,第一次 spawn 就是"初始化",后续 `--resume` 找不到历史
- 让 Station 的项目列表 = Claude Code 的真实认知,不会出现"Station 管着一个 Claude 不认识的项目"的矛盾

### 7.2 ~/.claude/projects/ 结构

```
~/.claude/projects/
├── -Users-me-my-app/                ← 目录名 = 路径的编码
│   ├── <session-uuid-1>.jsonl       ← 每个 session 一个 jsonl
│   └── <session-uuid-2>.jsonl
├── -Users-me-marketing-site/
│   └── ...
└── -C--Users-me-windows-project/    ← Windows 格式

编码规则:
  /Users/me/my-app → -Users-me-my-app
  (每个 / 替换为 -)

反推陷阱:
  /Users/me/my-app-repo
  → -Users-me-my-app-repo
  → 反推可能得 /Users/me/my/app/repo (错误!)

稳妥做法:
  读 session jsonl 第一行,里面包含 cwd 字段(真实路径)
```

### 7.3 扫描策略

- **启动时一次** — 确保进入 Web UI 就能看到最新项目列表
- **每 5 分钟一次** — 捕获用户在终端新开的项目
- **手动"立即刷新"按钮** — 用户刚在终端开完项目时立即同步

### 7.4 ProjectDiscoveryService 职责

```typescript
class ProjectDiscoveryService {
  // 扫描 ~/.claude/projects/ 返回发现的项目
  async scan(): Promise<DiscoveredProject[]>

  // 同步到 projects 表:新增发现的,标记消失的
  async syncToDatabase(): Promise<{ added, updated, missing }>

  // 启动定期扫描
  startPeriodicScan(intervalMs = 5 * 60 * 1000)

  // 私有:解析 jsonl 第一行得到真实 cwd
  private async resolveProjectPath(dirPath, dirname): string | null
}
```

### 7.5 项目状态

| 状态 | 含义 | Worker 行为 |
|---|---|---|
| `active` | 目录存在且正常 | 正常消化任务 |
| `missing` | `~/.claude/projects/` 下元数据还在,但目录已删 | 停止 Worker,UI 红色警示 |
| `path_unresolved` | 编码反推失败 | 不启动 Worker,UI 让用户手动指定路径 |

### 7.6 UI 交互

项目列表页**没有"新建项目"按钮**(这是故意的),用户看到的是清晰的引导:

```
────────────────────────────────────
项目管理                    [立即刷新]
────────────────────────────────────

🟢 my-app
   /Users/me/my-app
   20 sessions · 最后活动 5 分钟前

🟢 marketing-site
   /Users/me/mkt
   8 sessions · 最后活动 2 小时前

⚠️  old-project  [目录已不存在]
   预期路径: /Users/me/old
   [从列表删除]  [修正路径]

────────────────────────────────────
ℹ️  添加新项目
Station 只管理 Claude Code 认识过的目录。
要加新项目:
  1. 打开终端
  2. cd /your/new/project
  3. claude "你好"  (让 Claude Code 登记此目录)
  4. 回到这里点"立即刷新"
```

---

## 8. 项目集成管理

### 8.1 分层策略总览

Station 要为受管项目自动配置 Hook、MCP、Skill。关键是"**按影响范围匹配配置作用域**"分三层处理:

| 资源 | 写入位置 | 作用域 | 理由 |
|---|---|---|---|
| Stop Hook(notify.js) | `~/.claude/settings.json` | 用户全局 | 所有 Claude 都要能通知 Station,后端按 cwd 过滤 |
| Playwright MCP | `<project>/.mcp.json` | 项目级 | 只有受管项目需要,避免污染其他 repo |
| web-preview-reporter Skill | `<project>/.claude/skills/` | 项目级 | 同上 |
| station-collaborator Skill | `<project>/.claude/skills/` | 项目级 | 教 Claude 任务协作规范 |

### 8.2 Hook 的无状态设计

`notify.js` 只做转发,所有判断逻辑在 Station 后端:

```javascript
// ~/.claude/station/hook/notify.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const CONFIG_FILE = path.join(os.homedir(), '.claude/station/runtime.json');

function loadRuntimeConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const config = loadRuntimeConfig();
  if (!config) process.exit(0);  // Station 没启动过

  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let hookInput;
  try { hookInput = JSON.parse(raw); } catch { process.exit(0); }

  const body = JSON.stringify(hookInput);
  const req = http.request({
    host: '127.0.0.1',
    port: config.port,
    path: '/api/hook/notify',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Station-Token': config.hookToken,
    },
    timeout: 5000,
  }, (res) => res.on('end', () => process.exit(0)));
  req.on('error', () => process.exit(0));   // Station 没开就静默
  req.on('timeout', () => { req.destroy(); process.exit(0); });
  req.write(body);
  req.end();
}

main().catch(() => process.exit(0));  // 永不阻断 Claude Code
```

> 💡 **关键点**:Hook 脚本永远不变。Station 项目列表变化、集成启用/禁用,都不需要改 hook 脚本内容。这是关键的解耦设计。

### 8.3 后端的 cwd 过滤

所有 Hook 调用都落到 `/api/hook/notify`,后端在此判断是否处理:

```typescript
fastify.post('/api/hook/notify', async (request, reply) => {
  const token = request.headers['x-station-token'];
  if (token !== config.hookToken) {
    audit.log('hook.rejected', { reason: 'invalid_token' });
    return reply.code(403).send({ error: 'forbidden' });
  }

  const { cwd, session_id, transcript_path } = request.body;
  const project = projectRepo.findByPath(cwd);

  if (!project) {
    // cwd 不在受管项目里 — 用户手动跑的 Claude
    audit.log('hook.ignored', { reason: 'unknown_cwd', cwd });
    return reply.code(200).send({ ignored: true });
  }

  if (!project.integration_enabled) {
    audit.log('hook.ignored', {
      reason: 'integration_disabled', projectId: project.id
    });
    return reply.code(200).send({ ignored: true });
  }

  // 正常流程:记录 turn、截图、任务状态更新
  await hookReceiver.process({ project, session_id, transcript_path });
  return reply.code(200).send({ ok: true });
});
```

### 8.4 幂等集成管理

启用/禁用/升级操作都要**幂等** — 可以反复执行不出错。用 `_station_managed` 标记识别 Station 装的内容:

```jsonc
// ~/.claude/settings.json 里的 Station hook 块
{
  "hooks": {
    "Stop": [
      { /* 用户自己的 hook */ },
      {
        "matcher": "",
        "_station_managed": true,
        "_station_version": "0.3.0",
        "hooks": [{
          "type": "command",
          "command": "node ~/.claude/station/hook/notify.js",
          "timeout": 10
        }]
      }
    ]
  }
}
```

```jsonc
// <project>/.mcp.json 里的 Station MCP 块
{
  "mcpServers": {
    "user-existing-server": { /* 用户自己的 */ },
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest"]
    }
  },
  "_station_managed_servers": ["playwright"],
  "_station_version": "0.3.0"
}
```

禁用集成时,只删除 Station 标记的部分,保留用户自己的配置。

### 8.5 冲突检测

用户可能手动改过配置文件,Station 定期检测并提示:

```typescript
async detectConflicts(project) {
  const conflicts = [];

  // 检查 Skill 文件 checksum
  for (const skillName of ['web-preview-reporter', 'station-collaborator']) {
    const metaFile = path.join(project.path,
      '.claude/skills', skillName, '.station-managed.json');
    const skillFile = path.join(project.path,
      '.claude/skills', skillName, 'SKILL.md');

    const meta = JSON.parse(await fs.readFile(metaFile, 'utf8'));
    const current = await fs.readFile(skillFile, 'utf8');
    if (sha256(current) !== meta.checksum) {
      conflicts.push({
        resource: 'skill:' + skillName,
        type: 'modified',
        detail: '用户手动修改了 SKILL.md',
      });
    }
  }

  return conflicts;
}
```

UI 处理冲突:

```
⚠️ 检测到 3 处手动修改

[ ] skill:web-preview-reporter  被修改
    [查看差异]  [保留我的版本]  [恢复默认]

[ ] mcp:playwright              版本不同
    [查看差异]  [升级到最新]   [忽略]

[全部恢复默认]  [全部保留]
```

### 8.6 .gitignore 自动维护

启用集成时自动追加 ignore 条目,避免用户意外 commit:

```gitignore
# === Claude Code Station (managed, do not edit) ===
.claude/settings.local.json
.claude/skills/*/.station-managed.json
# === end Station ===
```

> 💡 不 ignore `SKILL.md` 本身。Skill 对团队有分享价值,用户自己决定是否 commit。Station 只 ignore 管理标记和本地专属 settings。

### 8.7 Station 自我同步

Station 启动时自动检查并修复全局 Hook 状态:

```typescript
async ensureGlobalInstalled() {
  const settings = await this.readGlobalSettings();
  const stationHook = settings.hooks?.Stop?.find(h => h._station_managed);

  if (!stationHook) {
    logger.info('global hook not installed, installing');
    await this.installGlobal();
    return;
  }

  if (stationHook._station_version !== STATION_VERSION) {
    logger.info(`hook version ${stationHook._station_version} → ${STATION_VERSION}`);
    await this.installGlobal();  // installGlobal 幂等
  }
}
```

### 8.8 启用集成的用户体验

点"启用集成"前必须先显示"将要做什么",不能默默执行:

```
为 my-app 启用 Station 集成

Station 将在这个项目里做以下修改:

📝 创建/修改文件:
  ✔ .mcp.json
    添加 Playwright MCP 服务
  ✔ .claude/skills/web-preview-reporter/SKILL.md
    控制 Claude 何时截图
  ✔ .claude/skills/station-collaborator/SKILL.md
    协作规范
  ✔ .gitignore
    追加 Station 相关 ignore 条目

ℹ️ 这些修改都可以通过"禁用集成"一键撤销
ℹ️ 全局 Hook 是一次性的,其他项目也能用

[取消]                            [启用集成]
```

---
## 9. API 设计

### 9.1 约定

- **Base URL**: `/api`
- **认证**: 全部需要登录 cookie,除了 `/api/auth/login` 和 `/api/hook/notify`
- **错误格式**: `{ error: { code, message, details? } }`
- **时间戳**: 统一 Unix 毫秒

### 9.2 认证

```
POST   /api/auth/login       body: { password } → { token, expiresAt }
POST   /api/auth/logout
GET    /api/auth/me         → { authenticated: bool }
```

### 9.3 Dashboard

```
GET    /api/dashboard/summary
→ {
    activeWorkers: 2,
    pendingTasks: 5,
    urgentPending: 1,
    inProgress: 2,
    awaitingReview: 3,
    recentTurns: Turn[10],
    emailsLast24h: 12,
  }
```

### 9.4 Tasks

```
GET    /api/tasks             ?status= &projectId= &urgency= &limit= &offset=
GET    /api/tasks/:id         → Task (含 turns, logs, 源邮件)
POST   /api/tasks             body: { title, prompt, projectId, urgency? }
PATCH  /api/tasks/:id         body: { title?, urgency?, prompt?(仅 pending) }
POST   /api/tasks/:id/cancel  → running 时 kill,pending 时直接 cancelled
POST   /api/tasks/:id/rerun   body: { feedback? } → 打回重做,生成新任务
DELETE /api/tasks/:id         → 软删除
```

### 9.5 Projects

```
GET    /api/projects               ?status= &integrationEnabled=
GET    /api/projects/:id
POST   /api/projects/rescan        → 立即触发扫描
PATCH  /api/projects/:id           body: { name?, tags?, description?, worker_enabled? }
DELETE /api/projects/:id           → 软删除
```

### 9.6 Project Integration

```
GET    /api/projects/:id/integration
       → IntegrationStatus {
           enabled, version, resources, globalHookStatus,
           needsUpdate, conflicts
         }
POST   /api/projects/:id/integration/enable
POST   /api/projects/:id/integration/disable
POST   /api/projects/:id/integration/upgrade
POST   /api/projects/:id/integration/repair   body: { strategy: 'reset'|'keep_user_changes' }
POST   /api/integration/global/install        (首次启动时自动调用)
POST   /api/integration/global/uninstall      (卸载 Station 前调用)
POST   /api/integration/upgrade-all           → 批量升级所有已启用项目
```

### 9.7 Workers

```
GET    /api/workers       → [{ projectId, status, currentTaskId?, queueLength }]
POST   /api/workers/:pid/pause   → Worker 完成当前后不取新任务
POST   /api/workers/:pid/resume
```

### 9.8 Emails

```
GET    /api/emails              ?direction= &sessionId= &limit= &offset=
GET    /api/emails/:id           → 含 classification 字段
POST   /api/emails               手动发邮件(不关联任务)
POST   /api/emails/:id/resend    失败邮件重发
POST   /api/emails/:id/reclassify  重新跑 LLM 分类
```

### 9.9 Settings

```
GET    /api/settings         ?category=
GET    /api/settings/:key
PUT    /api/settings/:key    body: { value }
```

### 9.10 Hook(特殊端点,无需用户认证)

```
POST   /api/hook/notify
  Header: X-Station-Token: <HOOK_TOKEN>
  Body: hook 输入 JSON 原样转发
  → 200 OK { processed: bool, reason?: string }
```

### 9.11 System

```
GET    /api/system/health        → { ok, uptime, imap, queue, version }
GET    /api/system/audit-log     ?event= &limit=
POST   /api/system/test-email
POST   /api/system/test-imap
```

### 9.12 WebSocket 事件

客户端连接 `/ws`(带 auth cookie),服务端推送事件:

```typescript
type WsEvent =
  | { type: 'task:created',   payload: { taskId, source } }
  | { type: 'task:queued',    payload: { taskId, position } }
  | { type: 'task:started',   payload: { taskId, projectId } }
  | { type: 'task:log',       payload: { taskId, stream, line } }
  | { type: 'task:turn',      payload: { taskId, turnId, preview } }
  | { type: 'task:done',      payload: { taskId } }
  | { type: 'task:failed',    payload: { taskId, error } }
  | { type: 'email:inbound',  payload: { emailId, from, subject } }
  | { type: 'email:classified', payload: { emailId, classification } }
  | { type: 'email:sent',     payload: { emailId } }
  | { type: 'worker:started', payload: { projectId } }
  | { type: 'worker:idle',    payload: { projectId } }
  | { type: 'worker:busy',    payload: { projectId, taskId } }
  | { type: 'project:discovered', payload: { projectId } }
  | { type: 'settings:changed', payload: { key } }
  | { type: 'system:info',    payload: { message, level } };
```

---

## 10. 前端设计

### 10.1 技术栈

| 维度 | 选型 | 理由 |
|---|---|---|
| 框架 | Vue 3 (Composition API) | 用户指定 Vue,Composition 便于 TS |
| 构建工具 | Vite | 快速 HMR,构建产物由 Fastify 托管 |
| 样式 | Tailwind CSS (手写) | 用户偏好,定制体验好 |
| 状态管理 | Pinia | Vue 官方推荐,类型友好 |
| 路由 | Vue Router | 标配 |
| UI 组件 | 不用组件库,手写 + Headless UI | 保持灵活 |

### 10.2 页面结构

```
/login            登录页
/                 → /dashboard
/dashboard        仪表盘(首页,默认路由)
/tasks            任务列表
/tasks/:id        任务详情(含对话历史、截图 gallery)
/projects         项目管理
/projects/:id     项目详情(含"集成"Tab)
/emails           邮件列表
/emails/:id       邮件详情
/emails/new       手动发邮件
/settings         设置中心
/settings/audit   审计日志
```

### 10.3 Dashboard 线框

```
┌──────────────────────────────────────────────────────────┐
│ Claude Code Station            🟢 在线     👤 我    ⚙️    │
├──────┬───────────────────────────────────────────────────┤
│      │                                                    │
│ 仪表盘│  ┌─ 今日概览 ──────────────────────────────────┐ │
│ 任务 │  │ [本周任务 12]  [待审查 3]  [活跃 Worker 2/3]│ │
│ 会话 │  └────────────────────────────────────────────────┘ │
│ 邮件 │                                                    │
│ 项目 │  ┌─ Worker 状态 ────────────────────────────────┐ │
│ 设置 │  │ 🟢 my-app    #43 running 3m  [2 queued]    │ │
│      │  │ 🟢 marketing #38 running 1m  [0 queued]    │ │
│      │  │ ⚪ docs     idle            [0 queued]     │ │
│      │  └────────────────────────────────────────────────┘ │
│      │                                                    │
│      │  ┌─ 需要审查的任务 (3) ─────────────────────────┐ │
│      │  │ ● 登录页加忘记密码     🕐 5 分钟前           │ │
│      │  │   [详情] [完成] [打回]                       │ │
│      │  │ ...                                            │ │
│      │  └────────────────────────────────────────────────┘ │
│      │                                                    │
│      │  ┌─ 实时活动 ────────────────────────────────────┐ │
│      │  │ [task:log]  #abc: Editing login.tsx...      │ │
│      │  │ [email:inbound] from you@personal.com       │ │
│      │  │ [task:turn] session #def 完成响应            │ │
│      │  └────────────────────────────────────────────────┘ │
└──────┴───────────────────────────────────────────────────┘
```

### 10.4 任务详情页线框

```
← 返回   #42 登录页加忘记密码     status: 等待审查

项目: my-app  |  优先级: normal  |  创建于 2h 前
[完成] [打回重做] [取消] [删除]

需求描述:
> 给登录页加个"忘记密码"链接,点击弹出...

对话历史:

┌─ You(创建任务)── 2h 前 ─────────────────┐
│ 给登录页加"忘记密码"链接...             │
└────────────────────────────────────────┘

┌─ Claude ─────── 1h 前 ─────────────────┐
│ 已完成,添加了 ForgotPasswordModal ...   │
│ [截图 1.png] [截图 2.png]  ← 缩略图     │
│ 点开查看大图(lightbox)                  │
└────────────────────────────────────────┘

执行日志:(可折叠)
> npm install
> tsc --noEmit
> ...

────────────────────────────────────────
对这次结果追加反馈(将创建新任务):
[__________________________________]
[ 发送 ]
```

### 10.5 状态管理模式

- 服务器是唯一真实数据源 — Pinia store 只做缓存 + 本地 UI 状态
- 乐观更新 — 改任务状态等先本地改 UI,失败回滚
- WebSocket 驱动刷新 — 收到 `task:updated` 自动刷新对应 task
- 不用 SWR/TanStack Query — Pinia + composable 够用,减少依赖

### 10.6 设计 Token

```css
/* tokens.css */
:root {
  --color-bg:        #0f172a;  /* slate-900 */
  --color-surface:   #1e293b;  /* slate-800 */
  --color-surface-2: #334155;  /* slate-700 */
  --color-text:      #f1f5f9;  /* slate-100 */
  --color-text-dim:  #94a3b8;  /* slate-400 */
  --color-accent:    #3b82f6;  /* blue-500 */
  --color-success:   #10b981;  /* emerald-500 */
  --color-warning:   #f59e0b;  /* amber-500 */
  --color-danger:    #ef4444;  /* red-500 */
}

[data-theme='light'] { /* 反色 */ }
```

---

## 11. 安全设计

### 11.1 威胁模型

Station 是本地工具,威胁不来自"互联网陌生人",而来自:

- **本地其他进程**:浏览器扩展、恶意软件、被劫持的 npm 包
- **网络层攻击**:若用户不小心把端口暴露到局域网
- **邮件通道**:邮件伪造、邮箱被盗、引用邮件污染

### 11.2 五层防御

```
层 1:网络监听范围
  默认 bind 127.0.0.1,不对外暴露
  用户要对外必须显式改配置 + UI 强烈警告

层 2:Web UI 认证(必须,不可关闭)
  单密码 + session cookie (HttpOnly + SameSite=Strict)
  密码 bcrypt hash 存 .env(不入 DB,避免 DB 泄露连带)
  login 失败速率限制:5 次失败封锁 10 分钟

层 3:Hook 端点专用 Token
  X-Station-Token header 必须匹配
  Token 在首次启动生成,写入 .env 和 runtime.json
  与 Web UI 密码是两个独立凭证

层 4:邮件通道防御
  ALLOWED_SENDER 精确白名单(单一发件人)
  REPLY_TOKEN 二次验证(邮件正文必须含)
  DANGEROUS_KEYWORDS 拦截(rm -rf, format, DROP TABLE...)
  所有拒绝写 audit_log,UI 可见

层 5:命令执行隔离
  Claude 子进程用当前用户身份(不提权)
  超时强制 kill(默认 30 分钟可配置)
  保留完整 stdout 审计
```

### 11.3 具体实现要点

| 威胁 | 对策 |
|---|---|
| CSRF | POST/PATCH/DELETE 校验 `Origin` header 匹配自身 |
| XSS | Vue 默认转义,不用 `v-html` 渲染 Claude 输出;markdown 用 DOMPurify |
| SQL 注入 | 全部 prepared statement,禁用字符串拼接 |
| 路径穿越 | 用户指定的路径做规范化 + 白名单检查 |
| 密码暴力破解 | 指数退避 + 账号封锁 |
| Session 劫持 | HttpOnly + SameSite=Strict + Secure (HTTPS) |
| 端口暴露 | bind 127.0.0.1 默认,配置暴露时 UI 强警告 |

### 11.4 审计日志

所有敏感事件写 `audit_log`,Settings → 审计页可查:

- `auth.login_success` / `auth.login_failed` / `auth.logout`
- `email.rejected`(含原因:sender/token/keyword)
- `job.spawned` / `job.cancelled` / `job.timeout`
- `settings.changed`(记录 key 和修改时间,不记 value 详情)
- `hook.rejected` / `hook.ignored`
- `integration.enabled` / `integration.disabled`
- `project.discovered` / `project.missing`

---

## 12. 部署与运行

### 12.1 目录结构

```
~/.claude/station/              用户数据目录
  .env                      敏感凭证(不入 git)
  station.db                SQLite
  runtime.json              当前运行时信息(port, token)
  station.lock              防多实例启动
  hook/
    notify.js               Hook 脚本
  screenshots/              截图缓存
  logs/
    backend.log
    imap.log
    worker-<pid>.log

~/.claude/station-app/          程序目录(可脱离数据目录)
  backend/
    dist/                   编译后 JS
    package.json
    node_modules/
  frontend/
    dist/                   静态资源(Vite 产物)
  migrations/
    001_initial.sql
    002_*.sql
  README.md
```

### 12.2 启动方式

```bash
# 前台(开发/调试)
claude-station

# 后台 daemon
claude-station start
claude-station status
claude-station stop
claude-station restart

# 查看日志
claude-station logs [--follow]
```

### 12.3 开发模式

```bash
# 后端(tsx watch,端口 5175)
cd backend && npm run dev

# 前端(Vite,端口 5174,proxy /api 到 5175)
cd frontend && npm run dev
```

### 12.4 生产模式

```bash
cd frontend && npm run build      # 产出 dist/
cd backend && npm run build        # 编译 TS → JS
cd backend && npm run start        # 后端托管前端 dist/
# 访问 http://localhost:5175
```

### 12.5 首次启动流程

1. 检测 `.env` 是否存在,不存在则生成随机 `STATION_HOOK_TOKEN` 和 Web UI 默认密码,控制台打印一次
2. 检测 `station.db`,不存在则运行所有 migration
3. `ProjectIntegrationService.ensureGlobalInstalled()` 注入全局 Hook
4. `ProjectDiscoveryService` 扫描一次 `~/.claude/projects/`
5. 启动 `TaskWorkerPool`(为每个 active 项目启动 Worker)
6. 启动 `IMAPPoller` 和 `EmailDigester`
7. Fastify listen 5175
8. 控制台输出访问地址和默认密码(仅首次)

### 12.6 跨平台差异处理

| 维度 | Windows | macOS / Linux |
|---|---|---|
| 安装路径 | `%USERPROFILE%\.claude\` | `~/.claude/` |
| 防休眠 | powercfg 设置 | systemd-inhibit / 系统偏好 |
| Daemon | `pythonw.exe` + DETACHED | double-fork + setsid |
| Hook 命令路径 | 绝对路径 | `~/.claude/station/hook/notify.js` |
| 子进程 | `CREATE_NO_WINDOW` 标志 | `start_new_session` |

---
## 13. 实施计划

### 13.1 阶段划分

#### 阶段 0:基础设施(已具备)

- Playwright MCP,web-preview-reporter Skill
- 这些在 Claude Code 官方生态,Station 直接复用

#### 阶段 1:MVP(约 5.5 天)

**目标**:完整闭环,替代现有 Python 版本。

**验收标准**:

1. 用户在 UI 创建任务 → Worker spawn claude → 完成后收到邮件
2. 邮件回复 → 进入任务池 → 对应项目 Worker 取用
3. 截图附件正确
4. 多任务按顺序消化,无并发冲突
5. Station 重启后,pending 恢复,running 转 failed
6. Web UI 登录、Hook token、邮件白名单全部可用

**阶段 1 包含的清单**:

- Fastify 骨架 + 认证 + 静态文件托管
- SQLite migrations(projects/tasks/turns/screenshots/emails/settings/audit_log/auth_sessions)
- ProjectDiscoveryService(启动扫描 + 定期扫描)
- ProjectIntegrationService.installGlobal() + .enableForProject()
- TaskPool + 单项目 ProjectWorker
- HookReceiver(`/api/hook/notify`)
- IMAPPoller + EmailService(简化版,不含 LLM 分类)
- SMTP 通知(开始 + 完成)
- WebSocket:task:started / task:log / task:done
- 前端:Login + Dashboard + Projects(基础)
- 一键创建任务弹窗

#### 阶段 2:LLM 分类 + 多 Worker(约 2 天)

- LLMClassifier 接入 Haiku API
- TaskWorkerPool 支持多项目 Worker
- 全局并发槽位控制
- 项目集成"启用/禁用/升级"操作
- 项目详情页"集成"Tab

#### 阶段 3:完整任务生命周期(约 2 天)

- Tasks List/Detail 页面(含对话历史、截图 gallery)
- 打回重做功能
- 取消任务、调整紧急度
- 失败任务的错误展示
- 冲突检测与修复 UI

#### 阶段 4:邮件中心 + 通知合并(约 2 天)

- Emails List/Detail
- EmailDigester(5 分钟合并窗口)
- "question" 类邮件自动回状态
- 手动重发失败邮件

#### 阶段 5:Settings + 打磨(约 1 天)

- 所有配置项在 UI 可改
- 测试连接按钮
- 审计日志页面
- 暗色/亮色主题
- 导出/导入数据

### 13.2 总计工时

| 阶段 | 工时(全职) | 关键交付 |
|---|---|---|
| 阶段 1 MVP | 5.5 天 | 完整闭环能跑 |
| 阶段 2 | 2 天 | 多项目并发 + LLM 分类 |
| 阶段 3 | 2 天 | 任务管理完整 UI |
| 阶段 4 | 2 天 | 邮件中心 |
| 阶段 5 | 1 天 | 打磨收尾 |
| **合计** | **约 12.5 天** | **全功能版本** |

> ℹ️ 业余时间实现可拉长到 4-5 周。建议 MVP 先跑通再逐步迭代。

### 13.3 技术债与后续规划

- 桌面 App 打包(Tauri/Electron)— 阶段 6,打包后可双击启动、原生通知
- 跨机器同步(多办公地点场景)— 需 git 仓库或云存储
- 任务依赖关系(任务 A 做完才做 B)— 未来需求
- Claude Code 升级适配 — 关注 `~/.claude/projects/` 结构是否变化
- Windows 的 Claude Code Desktop App 集成 — 观察官方方向

---

## 14. 风险与应对

### 14.1 已识别风险

| 风险 | 影响 | 应对 |
|---|---|---|
| Station 启动失败时 Hook 静默失败 | 任务完成不通知 | UI 加"系统健康"指示;定期 self-check |
| better-sqlite3 跨平台装包出错 | 装不上 Station | README 写清 Node 版本和 build tools 要求 |
| Gmail IMAP 偶尔被限连 | 收信延迟 | 指数退避重连,UI 显示连接状态 |
| 长任务超时被 kill,transcript 不完整 | 数据不一致 | 超时可配置;UI 提示"超时任务" |
| Station 升级时 DB schema 变化 | 数据迁移失败 | migration 严格版本控制,升级前自动备份 |
| Claude Code 升级改变 ~/.claude/projects 结构 | 项目发现失效 | 扫描代码包容异常,用户反馈机制 |
| LLM 分类判错紧急度 | 紧急任务被延迟 | UI 可手动覆盖,记录用户反馈用于后续优化 |
| 邮件钓鱼攻击 | 远程执行恶意命令 | 四层防御(sender + token + dangerous_keywords + LLM) |
| 用户邮箱被盗 | 攻击者远程控制 | 强制 REPLY_TOKEN + 定期轮换建议 + 审计日志可追溯 |
| Skill 文件被用户改过 | 行为不符预期 | 冲突检测 + UI 提示保留或恢复 |

### 14.2 未解决问题(需实施阶段验证)

- Claude Code 的 jsonl 第一行是否总包含 `cwd` 字段?— 阶段 1 第一天抽样验证
- 多 Worker 并发的 Anthropic API rate limit 实际表现 — 阶段 2 实测
- Skill 自动加载的实际触发率(Claude 是否真的会主动按 Skill 提示截图)— 阶段 1 MVP 期间观察

---

## 15. 待定问题与默认决策

### 15.1 已拍板的 13 项关键决策

| 主题 | 决策 |
|---|---|
| 后端技术栈 | Fastify + better-sqlite3 |
| 前端技术栈 | Vue 3 + Vite + Tailwind(手写) |
| Web UI 认证 | 必须加(单密码,bcrypt + .env) |
| 并发模型 | 多 Worker,项目间并行,项目内严格串行 |
| 任务执行 | Worker Spawn(无长驻 CLI) |
| 邮件 → 任务 | 完全 LLM 分类(Haiku),用户不参与分级 |
| 微信聊天分层 | 浅聊天(Haiku + DB context)/ 深聊天(只读 `claude -p` 在项目 cwd 里跑,限 Read/Glob/Grep + plan 模式)/ 任务路径(Worker + bypassPermissions)三条分离 —— 见 §5.6 / §5.7 |
| 紧急任务 | 插队不中断,通知用户"下一个先做" |
| 任务完成无回复 | 自动 done,可后续打回重做 |
| 截图 | Playwright MCP + web-preview-reporter Skill(已有) |
| Hook 传输 | HTTP POST 到本地 API |
| 项目添加 | 严格模式:只能选 Claude Code 已认识的目录 |
| ~/.claude/projects 扫描 | 启动一次 + 每 5 分钟 |
| 集成部署策略 | 全局 Hook + 项目级 MCP/Skill |

### 15.2 默认处理(实施时按此执行,除非你推翻)

| 问题 | 默认 |
|---|---|
| LLM 分类邮件是否传项目列表作 context | 是,每次约 500 token |
| 邮件合并窗口 | 5 分钟,设置里可改 |
| 取消 running 任务 | SIGTERM 5 秒后 SIGKILL |
| LLM 分类失败归到哪 | "默认收件箱项目"(用户在 Settings 选一个 active 项目作为兜底) |
| Worker idle 轮询频率 | 5 秒 |
| 任务完成判断 | 仅 exit code(阶段 1);阶段 3 加 Claude 输出分析 |
| 启动时 Hook 自检 | 不存在或版本过旧就自动安装,幂等 |
| MCP 名字冲突 | 追加不覆盖,冲突时 UI 提示用户 |
| 禁用集成是否清历史 | 不清,只停 Worker |
| 跨机器同步 | 超出 MVP 范围,未来支持 |

---

## 附录 A:核心代码片段

### A.1 notify.js 完整版

```javascript
#!/usr/bin/env node
// ~/.claude/station/hook/notify.js

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const CONFIG_FILE = path.join(os.homedir(), '.claude/station/runtime.json');

function loadRuntimeConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); }
  catch { return null; }
}

async function main() {
  const config = loadRuntimeConfig();
  if (!config) process.exit(0);

  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let hookInput;
  try { hookInput = JSON.parse(raw); } catch { process.exit(0); }

  const body = JSON.stringify(hookInput);
  const req = http.request({
    host: '127.0.0.1',
    port: config.port,
    path: '/api/hook/notify',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Station-Token': config.hookToken,
      'Content-Length': Buffer.byteLength(body),
    },
    timeout: 5000,
  }, (res) => {
    res.resume();
    res.on('end', () => process.exit(0));
  });
  req.on('error', () => process.exit(0));
  req.on('timeout', () => { req.destroy(); process.exit(0); });
  req.write(body);
  req.end();
}

main().catch(() => process.exit(0));
```

### A.2 web-preview-reporter Skill

```markdown
---
name: web-preview-reporter
description: Use this skill when finishing any task that produces visible
  UI/web changes. Capture a screenshot using Playwright MCP, save to disk,
  mention the file path using [SHOT: path] marker in final response.
---

# Web Preview Reporter

When you finish a task with visible UI changes, capture a screenshot and
embed a [SHOT: path] marker so the email notification attaches it.

## Steps

1. Find or start the dev server (check package.json for dev script,
   scan common ports: 5173, 3000, 8080, etc.)

2. Capture via Playwright MCP (browser_navigate, browser_take_screenshot)
   Save to ./screenshots/preview-<timestamp>.png
   Viewport: 1440x900 (or 375x812 for mobile)

3. In your final response, include on its own line:
   [SHOT: ./screenshots/preview-1729800000.png]

## Skip this skill when

- Pure backend/API work (no visual output)
- CLI tools, scripts, refactoring, tests
- Documentation/READMEs
- User explicitly said "no screenshots"

## Anti-patterns

- Taking screenshots of errors or blank pages
- Inventing paths that don't exist on disk
- 10+ screenshots of trivial variations
```

### A.3 station-collaborator Skill

```markdown
---
name: station-collaborator
description: Use this skill whenever STATION_TASK_ID env var is present.
  Follow Station output conventions for task tracking.
---

# Station Task Collaborator

## 1. Output progress markers

[PROGRESS: starting]
[PROGRESS: <brief description>]
[PROGRESS: completed]
[PROGRESS: blocked: <reason>]

## 2. End with clear summary

- What was accomplished (or why blocked)
- Files modified
- Follow-up actions

## 3. Screenshot markers

For UI changes, follow web-preview-reporter skill:
[SHOT: ./screenshots/xxx.png]

## 4. Never ask for user clarification mid-task

User is not at terminal. If ambiguous:
- Make reasonable assumption
- State it explicitly: [PROGRESS: assumption: ...]
- Never end turn with a question

## 5. Handle failures gracefully

At most 2 reasonable fixes, then stop:
[PROGRESS: blocked: <error summary>]
Include full error in summary. Don't spiral.
```

---

## 附录 B:完整目录结构

```
claude-code-station/
├── README.md
├── package.json                    # monorepo 根(workspaces)
├── .env.example
├── .gitignore
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts               # 入口
│   │   ├── config.ts
│   │   ├── db/
│   │   │   ├── index.ts
│   │   │   ├── migrate.ts
│   │   │   └── migrations/
│   │   ├── infra/
│   │   │   ├── eventBus.ts
│   │   │   ├── logger.ts
│   │   │   ├── spawnClaude.ts
│   │   │   ├── imapClient.ts
│   │   │   └── smtpClient.ts
│   │   ├── repositories/
│   │   │   ├── tasks.ts
│   │   │   ├── projects.ts
│   │   │   ├── emails.ts
│   │   │   ├── turns.ts
│   │   │   ├── settings.ts
│   │   │   └── audit.ts
│   │   ├── services/
│   │   │   ├── TaskService.ts
│   │   │   ├── ProjectDiscoveryService.ts
│   │   │   ├── ProjectIntegrationService.ts
│   │   │   ├── TaskWorkerPool.ts
│   │   │   ├── ProjectWorker.ts
│   │   │   ├── LLMClassifier.ts
│   │   │   ├── IMAPPoller.ts
│   │   │   ├── EmailService.ts
│   │   │   ├── EmailDigester.ts
│   │   │   ├── HookReceiver.ts
│   │   │   ├── SettingsService.ts
│   │   │   └── AuthService.ts
│   │   ├── routes/
│   │   │   ├── auth.ts
│   │   │   ├── dashboard.ts
│   │   │   ├── tasks.ts
│   │   │   ├── projects.ts
│   │   │   ├── emails.ts
│   │   │   ├── workers.ts
│   │   │   ├── settings.ts
│   │   │   ├── system.ts
│   │   │   ├── hook.ts
│   │   │   └── ws.ts
│   │   ├── middleware/
│   │   │   ├── auth.ts
│   │   │   ├── csrf.ts
│   │   │   └── error.ts
│   │   ├── assets/
│   │   │   └── skills/             # Station 内置的 Skill 模板
│   │   │       ├── web-preview-reporter.md
│   │   │       └── station-collaborator.md
│   │   └── utils/
│   └── test/
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── index.html
│   └── src/
│       ├── main.ts
│       ├── App.vue
│       ├── router/
│       ├── stores/
│       ├── api/
│       ├── composables/
│       ├── views/
│       │   ├── Login.vue
│       │   ├── Dashboard.vue
│       │   ├── TasksList.vue
│       │   ├── TaskDetail.vue
│       │   ├── ProjectsManage.vue
│       │   ├── ProjectDetail.vue
│       │   ├── EmailsList.vue
│       │   ├── EmailDetail.vue
│       │   ├── EmailCompose.vue
│       │   ├── Settings.vue
│       │   └── AuditLog.vue
│       ├── components/
│       └── styles/
├── hook/
│   └── notify.js                   # 被 Station 拷到 ~/.claude/station/hook/
├── scripts/
│   ├── setup.js                    # 一键初始化
│   ├── migrate-from-py.ts          # 从 Python 版迁移
│   └── generate-secrets.ts
└── docs/
    └── ARCHITECTURE.md              # 本文档
```

---

*文档结束 · Claude Code Station Architecture PRD v0.3*
