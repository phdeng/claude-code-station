# 开发计划 · 总览

> 本目录是 cc-station 正式实现的**分阶段作业手册**。每进入新阶段先重读对应 `stage-*.md`;每出一个阶段对照 `docs/test/smoke.md` 自测。

---

## 实施节奏

严格对齐 PRD §13 的五阶段划分,外加 stage 0 脚手架:

| 阶段 | 工时 | 文档 | 核心主题 |
|---|---|---|---|
| 0 | 0.5d | [stage-0-monorepo.md](./stage-0-monorepo.md) | yarn workspaces + shared-types + Fastify hello |
| 1 | 5.5d | [stage-1-mvp.md](./stage-1-mvp.md) | 完整闭环(DB + Worker + Hook + 简化邮件 + 前端切 API/WS) |
| 2 | 2d | [stage-2-llm.md](./stage-2-llm.md) | Haiku 真实分类 + rerun/question 分支 + 多项目并发 |
| 3 | 2d | [stage-3-lifecycle.md](./stage-3-lifecycle.md) | 打回重做 / 取消 / 软删恢复 / 冲突检测 UI |
| 4 | 2d | [stage-4-email.md](./stage-4-email.md) | EmailDigester 合并窗口 + outbound 强约束 + question 智能回复 |
| 5 | 1d | [stage-5-polish.md](./stage-5-polish.md) | CLI daemon + 打磨 + README |

合计约 12.5 天(含 0.5d 风险缓冲)。**分阶段交付验收,不一口气做完。**

---

## 跨阶段共享约定

这些决策在阶段 0 一次敲定,后续阶段不得推翻:

### 技术栈锁定(对齐 PRD §15.1 + 本次补充)

| 维度 | 选型 |
|---|---|
| 后端 | Node.js 24 · TypeScript 6 · Fastify 5 · better-sqlite3 12 · yarn 1.22 workspaces |
| 前端 | Vue 3.5 · Vite 8 · Tailwind v3.4 · Pinia 3 · Vue Router 4(沿用原型) |
| 数据库 | SQLite 单文件 + WAL · 手写 SQL migration runner(不引 ORM) |
| 校验 | zod 4 · Fastify schema 挂 zod,前后端复用类型 |
| 邮件 | imapflow + nodemailer 7 |
| LLM | @anthropic-ai/sdk · claude-haiku-4-5-20251001 |
| WebSocket | @fastify/websocket |
| 认证 | bcrypt 单密码 + @fastify/cookie HttpOnly SameSite=Strict |
| 日志 | pino + pino-pretty |
| 测试 | vitest + supertest(走 Fastify inject,不走真 HTTP) |
| CLI 打包 | tsup 单文件 esm |

**不引入**:Redis / 任何外部队列 · TypeORM/Prisma · NestJS · SSR · Storybook。

### monorepo 布局

```
cc-station/
├── package.json              # workspaces: [frontend, backend, packages/*]
├── tsconfig.base.json        # 共享 TS 配置
├── .env.example
├── frontend/                 # 沿用 prototype · 仅改 stores 内部实现
├── backend/                  # 新建
│   └── src/
│       ├── config.ts · cli.ts · index.ts · app.ts
│       ├── db/{index,migrate,migrations/*.sql}
│       ├── infra/{smtp,imap,anthropic,spawnClaude}[.mock].ts
│       ├── repositories/*.ts(每表一个 + mappers + index 工厂)
│       ├── services/*.ts(12 个:TaskService / TaskWorkerPool / ProjectWorker / ProjectDiscoveryService / ProjectIntegrationService / LLMClassifier(内嵌于 anthropicClient) / IMAPPoller / EmailService / EmailDigester / HookReceiver / SettingsService / AuthService)
│       ├── routes/*.ts(11 个)
│       ├── middleware/*.ts(auth / errorHandler)
│       └── assets/hook/notify.js
└── packages/
    └── shared-types/         # 前后端共享的 TS interface
```

### shared-types 包

- 所有跨端字段(Task / Project / Email / Settings / AuditLog 等)**只定义一次**,从 `@cc-station/shared-types` 导出
- 前端原有 `frontend/src/types/index.ts` 改为薄 re-export,下游 `@/types` 引用零改动
- 修改字段时**只改一处**;DB schema 跟随 shared-types 同步

### Mock 模式(从头内置,不后补)

所有外部副作用必经 **infra 适配器**,mock 版与 real 版共享接口:

| Adapter | Real 实现 | Mock 实现 |
|---|---|---|
| `smtpClient` | nodemailer | 内存队列 + 可导出 `getCapturedOutbound()` |
| `imapClient` | imapflow(stage 2+ 完善) | 内存队列 + `injectMockEmail()` 由 `/api/system/dev/inject-email` 调用 |
| `anthropicClient` | Haiku 4.5 SDK | 关键字规则(urgent/question/rerun) |
| `spawnClaude` | spawn `claude -p` detached | node 模拟 2-4s + 随机 exit code |

工厂模式 `infra/index.ts` 暴露 `createInfra(config)`,Service 只依赖接口。

**mock 开关**(运行时 env,不是模块加载时):
- `STATION_MOCK=1` 全开
- 细粒度:`STATION_MOCK_SMTP=1` / `STATION_MOCK_IMAP=1` / `STATION_MOCK_LLM=1` / `STATION_MOCK_CLAUDE=1`

### Outbound 邮件强约束(PRD §6.5 + 本次新增)

**所有 `direction='outbound'` 的邮件必须同时**:
- `projectId` 非空
- `taskId` **或** `digestTaskIds` 至少一项非空

**三层防护**:
1. DB CHECK 约束:`direction='inbound' OR (project_id NOT NULL AND (task_id NOT NULL OR digest_task_ids NOT NULL))`
2. API 层 zod schema:`POST /api/emails` 的 `projectId/taskId` 标 `.min(1)`,缺失直接 400
3. Service 层:`EmailService.sendTaskNotification` 签名强类型要求,违反记 `email.send_rejected` 审计

**无法定位任务/项目的场景走"不发送 + 审计"路径**,不产生孤儿邮件。question 类入件不含 `[Task #N]` 主题则不自动回。

### 双角色邮件账号(PRD §6.5)

- `email.station.*` —— Station 自己登录 SMTP/IMAP 的技术账号;密码在 `.env`
- `email.user.*` —— 用户日常邮箱,同时是 ALLOWED_SENDER 与唯一通知收件人
- 两账号**必须不同**;否则 Station 发出的通知会被当作"用户指令"回读,进入死循环

### 环境变量(`.env`)

| 变量 | 说明 |
|---|---|
| `STATION_ADMIN_PASSWORD_HASH` | bcrypt hash;空则 fallback 到 `cc-station` 默认密码 |
| `STATION_HOOK_TOKEN` | Hook 端点专用 token,首次启动自动生成 |
| `STATION_SMTP_PASSWORD` / `STATION_IMAP_PASSWORD` | Station 账号密码;永不入 DB |
| `ANTHROPIC_API_KEY` | Haiku 分类用 |
| `STATION_MOCK` + 细粒度 | mock 总开关 |
| `STATION_DATA_DIR` | 默认 `~/.claude/station` |
| `CLAUDE_BIN` | `claude` CLI 路径;空则走 `which claude` |
| `STATION_PORT` / `STATION_BIND` | 默认 5175 / 127.0.0.1 |

### 版本一致性

- PRD 版本、shared-types 版本、root package.json 版本、backend `config.version`、Station hook 的 `_station_version` 标记 —— **五个位置同步推进**
- 当前全部 `0.3.1`

---

## 交付节奏

```
阶段 0 完成 → 汇报 → 等放行
 ↓
阶段 1 完成 → 汇报 ← 最重要的 checkpoint(MVP 闭环可演示)
 ↓
阶段 2 → 汇报
 ↓
阶段 3 → 汇报
 ↓
阶段 4 → 汇报
 ↓
阶段 5 → 最终验收
```

每次汇报含:本阶段 diff 摘要、`docs/test/smoke.md` 自测核查结果、已知缺陷、下阶段前置确认。

---

## 如何用这份计划

- **进阶段前**:重读对应 `stage-*.md`,把"子任务"复制进 TaskCreate,逐条推进
- **出阶段后**:对照文件尾的 DoD 清单自测 + 跑 `docs/test/smoke.md` 对应脚本
- **字段/schema 变化**:改 `packages/shared-types/src/*.ts` 一处,DB 加 migration,其他地方自动对齐
- **PRD 更新**:所有 `stage-*.md` 末尾的"对齐 PRD §x.x" 引用必须重新 review
