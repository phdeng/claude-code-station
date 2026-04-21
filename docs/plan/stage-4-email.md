# Stage 4 · 邮件中心 + outbound 强约束

**工时**:2d · **状态**:✅ 已完成

---

## 本阶段目标

把邮件从"每事件一封直发"升级到"合并窗口 + 智能路由 + 完整审计"。同时最终落实 outbound **强约束**——所有发件必带项目+任务关联,DB / API / Service / UI 四层校验。

---

## 关键交付物清单

1. **EmailDigester** —— 5 分钟窗口合并同项目的非紧急事件;紧急直发;首条单发(便于 reply 续接)
2. **digestTaskIds 支持** —— 合并邮件用 `digest_task_ids` JSON 字段装多任务 id;CHECK 约束已在 migration 就绪
3. **EmailCompose UI 三步选择** —— 项目 → 任务 → 主题 → 正文;未选任务时"发送"按钮 disabled
4. **question 智能回复** —— 只在入件主题含 `[Task #xxxxxx]` 时自动回;否则转 ambiguous 让用户手动 EmailCompose
5. **失败邮件重发** —— `POST /api/emails/:id/resend`(**本阶段占位,Stage 5 可补**)
6. **新审计事件** —— `email.send_rejected` 记录 outbound 被拒的原因

---

## 前置依赖

- Stage 3 DoD 通过
- Stage 1 已实现 `EmailService.sendTaskNotification`(outbound 强约束三层校验已就位)

---

## 实施子任务(按顺序)

### 1. EmailDigester(1d)

1. `src/services/EmailDigester.ts` 构造:
   - `buffers: Map<projectId, BufferedEvent[]>`
   - `timers: Map<projectId, NodeJS.Timeout>`
   - `sentFirstByProject: Set<projectId>` —— 首条单发标记
2. `enqueue(task, event)`:
   - 紧急任务 → 直接 `emailSvc.notifyTaskEvent(task, event)` 并标记 sentFirst
   - 项目首条 → 同上
   - 其他 → push 到 buffer + 设 setTimeout(getWindowMs)
3. `flush(projectId)` 定时触发:
   - 单条 → `notifyTaskEvent` 常规路径
   - 多条 → 拼摘要正文 `[Digest] <projectName> · 过去 N 分钟 · M 条进展` + 行内每任务符号(✅/❌/⏳) + `sendTaskNotification({ projectId, digestTaskIds: [...], subject, bodyText })`
4. `flushAll()` 用于优雅停机 & 测试场景

### 2. app.ts 装配(0.25d)

1. 在 `buildDeps()` 里实例化 `EmailDigester(emailSvc, repos, () => settings.behavior.digestWindowMinutes * 60_000)`
2. `TaskWorkerPool` 的 `onEmailNotify` 改为 `(task, event) => digester.enqueue(task, event)`
3. 优雅退出(stage 5 CLI)调用 `digester.stop()` 清 timers

### 3. EmailCompose UI 重构(0.25d)

1. 字段从"自由收件人"改为 project + task 下拉:
   - project 下拉:`projectsStore.active`
   - task 下拉:`tasksStore.byProjectId(projectId)`;显示 `#id.slice(-6) · title · status`
2. watch projectId 变化清空 taskId
3. watch taskId 自动填充默认主题 `[Task #xxxxxx] <task.title>`
4. `canSubmit` computed 确保 projectId + taskId + subject + body 都非空
5. submit 调 `emailsStore.send({ projectId, taskId, subject, bodyText })`
6. 错误展示 ApiError.code 分支(`outbound_missing_association` / `invalid_project` / `task_project_mismatch`)

### 4. question 智能回复(0.25d)

已在 Stage 2 `IMAPPoller` 的 question 分支实现:
- `findParentTask(subject, projectId)` 正则提取 `[Task #N]`
- 找到 → `emailService.sendTaskNotification({ projectId: parent.projectId, taskId: parent.id, ... })`
- 找不到 → `logger.info + return`,不自动回(强约束)

### 5. 审计 + 列表展示(0.25d)

1. `AuditEvent` 加 `'email.send_rejected'`(已在 shared-types 里)
2. `EmailService.sendTaskNotification` 在缺 projectId/taskId 时 `repos.audit.log('email.send_rejected', { reason, subject })`
3. EmailsList/EmailDetail 展示关联项目色块 + 任务标题 + 任务链接

---

## 验收标志(DoD)

- [ ] 连续触发 5 个非紧急事件在 5 分钟内 → 合并成 1 封摘要邮件,DB `digest_task_ids` JSON 记录 5 个 task id
- [ ] 紧急事件插入 → 立即发出,不等窗口
- [ ] 项目首条事件直发(测试:清 sentFirst 后第一个事件不进窗口)
- [ ] question 邮件带 `[Task #xxxxxx]` → 收到 `Re: ...` 状态回复;不带 → 走 ambiguous 路径不自动回
- [ ] `POST /api/emails` 缺 projectId/taskId → 400 `outbound_missing_association`
- [ ] 集成测试 `EmailService.sendTaskNotification` 传空 taskId + 空 digestTaskIds → 返回 `{ok: false, error: '...'}` 并写入 `email.send_rejected` 审计
- [ ] EmailCompose UI 未选任务时"发送"按钮 disabled
- [ ] EmailsList 渲染关联项目 + 任务短码

---

## 已识别风险与缓解

| 风险 | 缓解 |
|---|---|
| Digester timer 在进程退出时仍 pending → 邮件丢失 | `digester.stop()` 在 CLI 优雅退出中调用;或停机前主动 `flushAll()` |
| 合并窗口期间进了大量事件 → 摘要邮件过长 | 单封摘要最多 20 行,超过分段发(留到用户反馈) |
| question 短码匹配冲突(不同 task id 末尾相同) | 最小短码长度 6,概率 1/60^6 = 百亿分之一;真冲突取首个 |
| "项目首条"标记在进程重启后丢失,导致重启后首封又单发 | 可接受行为;若严格需要可持久化到 DB |
| digestTaskIds JSON 无 FK 约束 | Service 层写入时已确保引用有效 task |

---

## 对齐 PRD

- §6.1 通知事件矩阵
- §6.2 防邮件轰炸的合并机制(5 分钟窗口 + 首发单发例外 + 紧急直发)
- §6.3 邮件主题里的 Task ID
- §6.5 双角色账号 + 新增的 Outbound 强约束

---

## 交付链接

- 代码:`backend/src/services/EmailDigester.ts` · `backend/src/services/EmailService.ts` · `backend/src/services/IMAPPoller.ts`(question 分支)· `frontend/src/views/EmailCompose.vue`
- 测试:`backend/src/integration.test.ts`(outbound_missing_association 校验)
- 冒烟脚本:`docs/test/smoke.md` § Stage 4
