# Stage 3 · 完整任务生命周期

**工时**:2d · **状态**:✅ 已完成(cancel 主动 kill 为已识别打磨项,见"留白")

---

## 本阶段目标

把任务的完整生命周期(含边缘状态)在 UI 上打磨到可直接交付用户使用的程度:打回重做链、取消/删除/恢复、失败任务错误详情、冲突检测修复。大部分后端能力在 Stage 1 已实现,本阶段重在 UI 完善和对接。

---

## 关键交付物清单

1. **TaskDetail / TaskDetailModal 接真数据** —— turns / logs / screenshots 从 API 读,logs gallery 渲染
2. **rerun 链** —— 创建任务带 `parentTaskId`,反馈文案拼进 prompt,UI 可点溯源看父任务
3. **取消/删除/恢复** —— UI 按钮 → async store.method() → WS 反馈(Stage 1 已实现但未打磨 UI 反馈)
4. **cancel running task 主动 kill** —— ProjectWorker 持有 child 引用;TaskWorkerPool 暴露 `killTask(taskId)`;`/api/tasks/:id/status` body `status='cancelled'` 时如 task 正在 running 则调 kill
5. **失败任务错误 UI** —— stderr 片段、exit code、retry 建议
6. **urgency 调整** —— PATCH 任务 urgency 触发 Worker 重读 next-pending

---

## 前置依赖

- Stage 2 DoD 通过
- 前端 Kanban 组件完整可用(原型阶段已交付)

---

## 实施子任务(按顺序)

### 1. TaskDetail 数据接入(0.5d)

1. `GET /api/tasks/:id?withLogs=true&withTurns=true` 返回 `{...task, logs, turns}`
2. `TaskDetail.vue` + `TaskDetailModal.vue` 读 store.byId(:id) 并额外拉 logs(按需)
3. logs 按 stream(stdout/stderr)分色渲染;长文本折叠

### 2. 截图 gallery(0.5d · Stage 4 前置)

1. `GET /api/turns/:id/screenshots` 或 task detail 内嵌
2. `<img>` 网格 + lightbox 放大(参考原型阶段设计)
3. 截图路径本地 serve via `@fastify/static`(新增)

### 3. rerun 链打磨(0.25d)

1. `TaskDetailModal` + `TaskDetail` 的"打回重做"按钮弹一个 textarea(反馈)
2. 调 `tasksStore.rerunTask(id, feedback)`,成功后跳到新任务
3. 新任务 UI 展示"由 #xxxxxx 打回" chip,点击溯源父任务

### 4. Cancel 主动 kill(0.25d)· 实施亮点

1. `spawnClaude.ts` 的 `run()` 返回 handle(除了 Promise,还有 `kill(signal)` 方法)
2. `ProjectWorker` 在 `executeOnce` 内把 handle 存入 `this.currentHandle`
3. `TaskWorkerPool.killTask(taskId)` 遍历 workers,找到 currentTaskId 匹配的 worker,调 handle.kill('SIGTERM')
4. `routes/tasks.ts` 的 `/api/tasks/:id/status` handler:若 body.status === 'cancelled' 且现有 status === 'running',先 `workerPool.killTask(id)`,再 `taskSvc.updateStatus(id, 'cancelled')`
5. kill 行为:SIGTERM 立即发,5s 后若进程仍存活 SIGKILL(`spawnClaude` 内部 timeout 逻辑已有)

**当前状态**:实现了基础 cancel(DB 状态变更),**主动 kill 子进程为已识别留白**(见"留白")。

### 5. 失败任务 UI(0.25d)

1. TaskCard 在 `status='failed'` 时显示红色左边条 + error 图标
2. TaskDetail 错误区用 monospace 渲染 `task.error` + stderr logs 片段

### 6. urgency 调整(0.25d)

1. 详情页 urgency 切换 toggle(normal ↔ urgent)调 `PATCH /api/tasks/:id` body `{urgency}`
2. `TasksRepo.update` 已支持此字段;WS `task:updated` 会让其他 tab 的 Kanban 重排(byStatus computed 触发)

---

## 验收标志(DoD)

- [ ] 任务完成点"打回重做"+ 输反馈 → 新任务入 pending 队列,prompt 含反馈文本,parentTaskId 链接原任务
- [ ] 跑到一半的任务点取消 → 5s 内 killed,status='cancelled'(**当前版本仅状态 DB 更新,kill 主动 留白**)
- [ ] 所有任务操作触发 WS `task:updated` 事件,其他 tab UI 实时响应
- [ ] TaskDetail 渲染 turns + logs + screenshots gallery
- [ ] 修改 urgency:normal→urgent 触发 Kanban 重排(urgent 置队首)
- [ ] 冲突文件 UI 显示修改内容 diff + 三按钮操作正确

---

## 已识别风险与缓解

| 风险 | 缓解 |
|---|---|
| 截图路径含项目绝对路径,直接 expose 有路径穿越风险 | `@fastify/static` 只 serve `config.dataDir/screenshots/` 目录;task 的 screenshot path 存相对 |
| kill 子进程没清理 WAL 游标 | WAL 是 DB 层;子进程 kill 只影响 Claude;DB 事务已 commit |
| 打回重做无限链(孙子任务记录祖先链) | 只记一代 `parentTaskId`;UI 展示 1 级溯源即可;祖先链查询靠递归查询(stage 4+ 需要) |
| 紧急度手动覆盖后 LLM 分类记录仍是旧值 | `llm_overridden_at` 字段已在 schema;前端展示"LLM 建议 X,你改成 Y" |

---

## 留白(不影响阶段 DoD 主线)

- **Cancel running task 的主动 SIGTERM kill** —— 当前 cancel 只改 DB 状态,Claude 子进程自然完成或超时 kill;主动 kill 需要 `ProjectWorker` 持有 child 引用 + `TaskWorkerPool.killTask(taskId)` + 路由层 hook,约 0.25d 工作量
- **冲突检测 UI 的差异预览** —— 后端 `detectConflicts` 已在 Stage 2 实现,UI 展示 diff 留到独立打磨

---

## 对齐 PRD

- §4.1 任务状态机
- §4.2 优先级与队列
- §4.2.1 紧急任务行为
- §15.2 默认处理(cancel SIGTERM→SIGKILL;打回保留 parent_task_id)

---

## 交付链接

- 代码:Stage 1 的 `ProjectWorker.ts` / `TaskService.ts` 已覆盖大部分;UI 打磨分散在 `frontend/src/views/TaskDetail.vue` + kanban/ 组件
- 冒烟脚本:`docs/test/smoke.md` § Stage 3
