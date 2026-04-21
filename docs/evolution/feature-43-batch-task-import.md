# Feature 43 — batch-task-import

一次性从 CSV / YAML / JSON 文件批量导入任务,适合"早会列了 15 件事"→ 一键落入队列的场景。

## 用户故事

1. 作为每周早会后要把一堆 TODO 拆成任务的用户,希望把会议记录整理成 CSV 或 YAML,粘贴或上传 → Station 一次创建 15 个任务。
2. 作为跨项目协调者,希望批量导入支持"每行指定 project / urgency / depends_on",与 F33 依赖图组合使用。
3. 作为严谨用户,希望导入前**预览**所有解析结果,确认后再真执行;且有 dry-run 模式。

## 核心价值

"一次创建一个任务"是 UI 默认,但用户的实际工作流经常是"一批同时规划好"。F43 让 Station 能直接承接会议纪要 / 需求文档 / TODO list,不需要用户逐条手敲。没这个:批量场景用户要么逐条录入(累),要么简单合并成一个巨型任务(Claude 难消化)。

## 交互流程

1. `/tasks/import` 新页,粘贴或上传以下格式:
   - CSV(标题 / prompt / project / urgency / depends_on):
     ```
     title,prompt,project,urgency,depends_on
     "升级 fastify","yarn add fastify@5 && 跑测试",cc-station,normal,
     ```
   - YAML:
     ```yaml
     - title: 升级 fastify
       prompt: yarn add fastify@5 && 跑测试
       project: cc-station
       depends_on: [task-42]
     ```
   - JSON 数组
2. **解析预览**:表格展示所有行,校验状态(✓ / ⚠️ 警告 / ❌ 错误)
   - project 未知 → 错误
   - urgency 非法 → 警告,默认 normal
   - depends_on 指向不存在 task → 错误
3. 用户点"全部创建"→ 单事务批量 insert;失败整体回滚
4. **Dry-run**:勾选后只解析展示,不真创建
5. **失败降级**:
   - 语法错:行号级错误提示,不允许执行
   - 部分行合法部分错:不执行(要求全对才进),避免半导入造成数据不一致

## 数据与依赖

- **新表**:无(直接写 tasks)
- **新 API**:
  - `POST /api/tasks/batch-parse` — 解析但不创建(dry-run)
  - `POST /api/tasks/batch-create` — 真创建(需事务支持)
- **复用**:TaskService;F33 的 depends_on 机制
- **WS 事件**:`tasks:batch_created`(推送批量事件)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 导入的行最终都落入 tasks 表,没有隐性状态
- **Unix + 本地优先** ✅ 纯文本解析,无外部服务
- **默认安全 + 透明操作** ✅ dry-run 默认;预览后才确认;事务保证原子性
- **优雅降级** ✅ 错误行级反馈;全或无保证一致
- **Worker Spawn 不动摇** ✅ 批量只是创建 pending,由 Worker 池自行消化

## 开放问题

1. **上限** — 一次导入上限多少?建议 200 行,超出分批。更大可能造成 SQLite 事务长阻塞。
2. **字段扩展性** — 未来可能加字段(tags / estimated_time / ...),CSV 列顺序不稳定。建议 YAML/JSON 为推荐格式,CSV 仅"header 必须命名"约束。
3. **项目名映射** — 用户输入项目名 vs 项目路径,哪个作主键?建议允许两者,按优先级尝试。
4. **依赖按顺序** — depends_on 引用同批次未创建的任务怎么办?建议同批内允许引用后续行(拓扑排序后创建),跨批不支持。
5. **与 F33 的 DAG 关系** — 批量导入带 depends_on 时,是否同时生成 DAG 视图用户确认?建议是,形成"任务计划图"。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 规划型用户刚需;临时任务用户不碰 |
| 落地难度 | 2 | 解析 + 事务 + 预览 UI,工程量小 |
| 风险 | 2 | 解析错误 / 事务失败 都有明确处理;主要风险是"导入后 Worker 池爆满" |
| 可降级性 | 5 | 关闭入口即完全消失,不影响其他 |
| 自我进化属性 | 1 | 输入扩展;不是学习型 |
