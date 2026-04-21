# 测试计划 · 总策略

> 与 `docs/plan/` 配对使用:每阶段结束按 `smoke.md` 对应章节自测,对齐 PRD §13.1 验收清单。

---

## 分层

| 层 | 工具 | 目标 | 位置 |
|---|---|---|---|
| **单测** | vitest + 内存 SQLite | Service / util 纯逻辑;不真连外部;快速反馈(<1s) | `backend/src/**/*.test.ts`(就近摆) |
| **集成测** | vitest + supertest + Fastify inject + 全 mock infra | API 端点闭环 + DB 持久化 + WS 事件;不真启监听 | `backend/src/integration.test.ts`(或 `test/integration/*.test.ts`) |
| **手工冒烟** | curl / 浏览器 | PRD §13.1 验收清单逐条走一遍;真 Gmail / 真 Claude CLI 由用户决定 | `docs/test/smoke.md` |

**不做 E2E**(Playwright 级别)—— 在 mock 模式下集成测足够,真实模式下只做手工冒烟。

---

## 运行

```bash
# 全跑(默认当前 10 个测试用例)
yarn workspace cc-station-backend test

# watch 模式开发时
yarn workspace cc-station-backend test:watch

# type-check 全 workspace
yarn type-check

# frontend 目前没单测(原型以 UI 为主,review 代替);若需加就用 vitest + @vue/test-utils
```

---

## Mock 基础设施

**所有**集成测都走 `STATION_MOCK=1`:

```ts
beforeEach(() => {
  process.env.NODE_ENV = 'test'
  process.env.STATION_MOCK = '1'
  resetDb()   // :memory: 重建
})
afterEach(() => resetDb())
```

**运行时读 env**是关键(详见 `docs/plan/README.md` Mock 模式章节):`createInfra()` 内部再读 `process.env.STATION_MOCK_*`,覆盖模块加载时评估的 `config.mock.*`。这让测试 `beforeEach` 设的 env 能生效。

### 可操作 API

- `getCapturedOutbound()` · `clearCapturedOutbound()` —— 检查 mock SMTP 发出的邮件
- `injectMockEmail({ from, subject, bodyText })` —— 把入件推入 mock IMAP 队列(触发分类 + 建任务)
- `deps.digester.flushAll()` —— 跳过 5 分钟窗口立即 flush(避免测试 slow)
- `deps.workerPool.stopAll()` —— 每个测试末尾清理

---

## 约束

### 必须覆盖的路径

见 `unit.md` + `integration.md` 清单;下列不可降级:
- Task 状态机(pending → running → done/failed)+ 崩溃恢复
- Outbound 邮件强约束(DB CHECK + API 400 + Service 层三层防护)
- Auth 锁定(5 次失败 10 分钟)
- IMAPPoller 四层过滤(sender / token / keywords / LLM)
- Worker 原子 claim(`UPDATE ... WHERE status='pending'`)

### 测试数据

- 每个测试在 `beforeEach` 里自己建项目(`projects.insert(...)`)和 Worker;不依赖全局 seed
- 避免测试间共享 mock SMTP 内存(用 `clearCapturedOutbound()` 或断言幂等)

### 时间

- mock Claude 耗时 2-4s → 整体测试 ~8s
- 单测不要超 50ms;集成测单例不要超 10s
- 全套 `yarn test` 预期 <15s(当前 ~8.5s)

---

## 当前覆盖概览

| 测试文件 | 数量 | 主题 |
|---|---|---|
| `backend/src/db/db.test.ts` | 4 | migrations / Project CRUD / Task claim + recovery / outbound CHECK |
| `backend/src/index.test.ts` | 4 | health / 401 未登录 / 登录后可 GET tasks / POST emails 400 校验 |
| `backend/src/integration.test.ts` | 2 | Worker 执行闭环 / inbound 邮件触发建任务 |
| **合计** | **10** | 全绿 |

---

## 验收清单映射

PRD §13.1 → `smoke.md` 各阶段段落:

| PRD MVP 验收 | 对应 smoke 章节 |
|---|---|
| UI 创建任务 → Worker spawn → done + 邮件 | Stage 1 § 完整闭环 |
| 邮件回复 → 入任务池 → 被取用 | Stage 2 § rerun 分支 |
| 截图附件正确 | Stage 3 § 截图 gallery |
| 多任务顺序消化,无并发冲突 | Stage 2 § 多 Worker 并发 |
| 重启后 pending 恢复、running 转 failed | Stage 1 § 崩溃恢复 |
| Web UI 登录、Hook token、邮件白名单全部可用 | Stage 1 § 认证 · Stage 1 § Hook · Stage 2 § 邮件四层 |
