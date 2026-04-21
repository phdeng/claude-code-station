# Stage 2 · LLM 分类 + 多 Worker 并发

**工时**:2d · **状态**:✅ 已完成

---

## 本阶段目标

把 Stage 1 的 mock 分类器换成真实 Claude Haiku 4.5 调用;完成 IMAP 入件的四个分支(new_task / rerun / question / ambiguous)并接入对应业务;多项目并发已在 Stage 1 可用,本阶段验证 + 轻度完善。

---

## 关键交付物清单

1. **`LLMClassifier` 真实实现** —— 走 `@anthropic-ai/sdk` + `claude-haiku-4-5-20251001`;system prompt + user prompt 结构化;JSON 解析 + 兜底
2. **`IMAPPoller` 四分支** —— new_task / ambiguous(建 pending 任务)· rerun(找 parent 调 `TaskService.rerun`)· question(查 parent 后调 `EmailService.sendTaskNotification` 发状态回复)
3. **parent task 定位器** —— 正则提取 subject 里的 `[Task #xxxxxx]` → id.slice(-6) 匹配;找不到 fallback 最近 done 任务
4. **分类失败兜底** —— `logger.warn` + 返回 `{ taskType: 'ambiguous', projectHint: null, reasoning: 'LLM 调用失败:...' }`
5. **多 Worker 已生效的验证** —— Stage 1 `TaskWorkerPool.acquireSlot` 已实现槽位控制;本阶段做 2 项目并发测试

---

## 前置依赖

- Stage 1 DoD 通过
- `ANTHROPIC_API_KEY` 配好(真实测试)· mock 模式无需

---

## 实施子任务(按顺序)

### 1. Anthropic SDK 接入(0.5d)

1. `yarn workspace cc-station-backend add @anthropic-ai/sdk`
2. 重写 `src/infra/anthropicClient.ts`:
   - `new Anthropic({ apiKey })`
   - System prompt 明确 JSON schema + 规则(urgent/urgent/question/rerun 判定)
   - User message 模板:`<known_projects>` + `<recent_tasks>` + `<email>`
   - 响应 `content[].text` join → 剥 ```json 围栏 → `JSON.parse` → `validateClassification`
   - try/catch 兜底返回 ambiguous
3. 保持 `.mock.ts` 不变(关键字规则)

### 2. IMAPPoller 分支完善(0.5d)

1. 把 Stage 1 "只处理 new_task" 的逻辑扩成 switch(taskType):
   ```
   new_task / ambiguous → taskService.createTask(...)
   rerun → findParentTask() + taskService.rerun(parent.id, cleaned_prompt)
   question → findParentTask() + emailService.sendTaskNotification(projectId, taskId, 'Re: ...' body)
   ```
2. `findParentTask(subject, projectId)`:
   - 正则 `/\[task #([a-z0-9_-]+)/i` 提取短码
   - 对 projectId 内所有任务按 `id.slice(-shortCode.length)` 匹配
   - fallback:该项目最近 status='done' 的任务
3. question 类无 parent → **不自动回**(outbound 强约束禁止孤儿邮件)

### 3. 多 Worker 并发验证(0.25d)

Stage 1 `TaskWorkerPool.acquireSlot` 已在实现。本阶段只验证:
1. `settings.behavior.maxConcurrentJobs` 默认 `min(3, cores-1)`
2. Worker N+1 在 `acquireSlot` 里 1s 轮询等空闲
3. 项目内串行(同一 ProjectWorker 只有一个 `executeOnce` 在跑)

### 4. 紧急任务插队(0.25d)

Stage 1 `TasksRepo.nextPending` 已用 `ORDER BY CASE urgency WHEN 'urgent' THEN 0 ELSE 1 END` 实现。本阶段验证:
1. pending 队列里同时有 normal + urgent → Worker 先取 urgent
2. urgent **不中断**当前 running 任务(PRD §4.2.1)

### 5. ProjectIntegration 冲突检测(0.5d · 放 Stage 2 而非 Stage 3)

1. 计算 Skill 文件 sha256 checksum,写入 `.claude/skills/<name>/.station-managed.json`
2. `detectConflicts(project)`:读 metaFile + 对比 SKILL.md 当前 checksum
3. `GET /api/projects/:id/integration` 返回 `conflicts: [{ resource, type, detail }]`
4. 前端 ProjectDetail "集成" Tab 展示冲突列表 + 三按钮(查看差异 / 保留我的 / 恢复默认)—— UI 完整实现推到 Stage 3

---

## 验收标志(DoD)

- [ ] 真实模式(配 ANTHROPIC_API_KEY):发 5 封邮件(2 紧急 + 2 常规 + 1 question)→ 分类 json 字段齐全 → 4 封建任务,紧急插到队首;question 收到 Re: 状态回复
- [ ] mock 模式:含 "紧急" 关键字 → `urgency='urgent'`;含 "吗?" → `taskType='question'`;Re: 开头 → `taskType='rerun'`
- [ ] LLM 调用模拟失败(`ANTHROPIC_API_KEY` 改错)→ fallback 到 ambiguous,仍能建任务
- [ ] 2 个项目同时有 pending 任务 → 2 个 ProjectWorker 并发执行,`workerStates` 各自 busy
- [ ] 人为把 max_concurrent_jobs 改成 1 → 第 2 个 Worker 等待 slot
- [ ] 手动改 `.claude/skills/web-preview-reporter/SKILL.md` → `GET /api/projects/:id/integration` 返回 conflicts 含此文件

---

## 已识别风险与缓解

| 风险 | 缓解 |
|---|---|
| Haiku 输出非标准 JSON(markdown 围栏 / 前后文字)| `replace(/^```(?:json)?\s*/i, '')` + `replace(/\s*```$/, '')`;解析失败兜底 ambiguous |
| Anthropic rate limit(并发多邮件分类) | 全局 token bucket(stage 3+ 引入;本阶段项目数少不紧迫) |
| question 回复的 projectId/taskId 无法定位 → outbound 强约束触发 | 若 parent 找不到,跳过自动回 + audit `email.send_rejected` |
| rerun 短码匹配歧义(多任务 id 末尾相同) | 短码长度 ≥ 6 冲突概率极低;真冲突取首个即可 |
| LLM 分类"紧急"判断偶有失误 | UI 可手动改 urgency,记 `llm_overridden_at`(stage 3 UI 实现) |

---

## 对齐 PRD

- §5 LLM 邮件分类(模型 / Schema / Prompt 模板 / 失败兜底)
- §6.1 通知事件矩阵(question 回复)
- §4.2 紧急任务行为
- §8.5 冲突检测

---

## 交付链接

- 代码:`backend/src/infra/anthropicClient.ts`、`backend/src/services/IMAPPoller.ts`
- 冒烟脚本:`docs/test/smoke.md` § Stage 2
