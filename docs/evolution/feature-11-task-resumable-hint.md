# Feature 11 — task-resumable-hint

失败任务自动定位"最后一个成功步骤",生成"从此处继续"的新任务 prompt 草稿(只生成,不自动入队)。

## 用户故事

1. 作为用户,一个跑了 40 分钟的大 refactor 任务在倒数第二步 failed;我不想从头跑,希望 Station 给我一个草稿:"前面做了 A/B/C,卡在 D,建议你这么继续"。
2. 作为严谨用户,续跑建议只能是**草稿**,我必须点"创建"才真正入队;避免自动重试链式失败。
3. 作为要统计效果的用户,我希望这种"续跑任务"能和原任务关联,看清续跑成功率。

## 核心价值

Worker Spawn 模型下,任务失败 = 整个任务丢弃。用户对"长任务"产生恐惧,倾向把任务拆得很碎来降风险。续跑建议让"失败"从彻底归零变成"从哪里摔的再爬起来",显著提升长任务的可用性。

## 交互流程

1. 任务详情页(status=failed)出现"生成续跑建议"按钮。
2. **扫描逻辑**:
   - 从 `task_logs` 找最后一个 `[PROGRESS: completed]` 或 `[PROGRESS: <x>]`(作为最后已知进度点)
   - 找第一个 stderr / non-zero 特征行(作为"在哪里摔的")
   - 读原 prompt
3. **Haiku 生成草稿**:固定 schema:`{summary_so_far, failure_point, suggested_prompt, confidence}`;confidence < 0.5 则不生成草稿,只显示"信息不足,请手动分析"。
4. **呈现**:Modal 展示草稿 + 原失败点 diff,用户可编辑 prompt 后点"创建任务";新任务入 tasks 表,`parent_task_id` 指回原任务。
5. **降级**:
   - Haiku 不可达 → 只拼凑"原 prompt + 最后 20 行日志" 的朴素模板,不做 AI 摘要
   - 无任何 PROGRESS 标记(旧任务或没装 station-collaborator skill) → 提示用户"任务未产生进度标记,建议启用该 Skill"

## 数据与依赖

- **新字段**:`tasks.parent_task_id INTEGER NULL`
- **新 API**:`GET /api/tasks/:id/resume-draft`、`POST /api/tasks/:id/resume`(创建子任务)
- **复用**:`tasks`、`task_logs`
- **WS 事件**:无
- **外部服务**:Claude Haiku(可选,可降级)

## 原则自检

- **对齐真实源** ✅ 新任务走现有 tasks 表;`parent_task_id` 是从属关系,不颠覆真理源
- **Unix + 本地优先** ✅ 纯 Station 内部逻辑
- **默认安全 + 透明操作** ✅ 草稿必须用户确认才入队;不自动重试链式任务;Audit 记录 parent→child
- **优雅降级** ✅ 无 LLM 退化为朴素模板;无 PROGRESS 标记有清晰提示
- **Worker Spawn 不动摇** ✅ 续跑本质是"创建新任务",完全走 Worker Spawn 正常路径;不改变"失败 = 进程退出"的模型

## 开放问题

1. **续跑的幂等性**:有些任务不幂等(已经写了半个文件),续跑可能造成重复写入。要不要在 prompt 草稿里显式标注"前面可能已产生副作用"警告?
2. 是否直接利用 `claude --resume <session-id>` 而不是创建全新任务?前者 Claude 自带 session 恢复,但会与 Worker Spawn "每任务独立 spawn" 精神冲突 —— 需要明确取舍。
3. 续跑任务的 Skill / CLAUDE.md 注入是否和原任务完全一致?是否要把"你正在续跑 #N"也注入 prompt?
4. 统计口径:续跑成功是否归入原任务成功率?还是单独统计"续跑挽救率"?
5. 深度限制:续跑链(A → A'→ A'')允许几层?需要上限防无限重试。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 直接让"敢做长任务"成为可能,心理预期改变大 |
| 落地难度 | 3 | Haiku prompt 设计 + 扫描算法 + parent_task_id 关联;主要难在推断质量 |
| 风险 | 3 | 续跑产生副作用重复 / 链式失败 / 与 claude --resume 冲突 都需明确决策 |
| 可降级性 | 4 | 关掉按钮即失效,已有的 parent_task_id 数据保留无副作用 |
| 自我进化属性 | 4 | 让 Station 从"执行失败就算了"变成"帮你续上",明显的智能化 |
