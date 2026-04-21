# Feature 29 — email-thread-grouping

把同一对话的多轮邮件(初次通知 → 用户回复 → 打回 → 新通知)在 UI / 数据层显式归组为"对话线程",避免 emails 列表变成扁平流水账。

## 用户故事

1. 作为翻 Station 邮件历史的用户,希望看到"这次 bugfix 的 5 轮来回"是一个线程而不是 5 条独立邮件。
2. 作为继续某个旧话题的用户,希望可以直接在 UI 里"回复这个线程",而不是去邮件客户端找。
3. 作为担心邮件匹配逻辑的用户,我希望 Station 对线程归组的决策**透明可调**,误归时能手动拆分/合并。

## 核心价值

当前 emails 表是流水,direction inbound/outbound 标注,但"谁回复谁"没有显式关联。用户检索历史对话要靠主题猜。F29 把隐性关联显式化,让邮件成为一等"对话档案"。没这个:邮件历史随量增长越来越难用。

## 交互流程

1. EmailThreadGrouper 在新邮件入表时(inbound / outbound 都扫):
   - 基于 RFC 2822 `In-Reply-To` / `References` header 关联(标准邮件线程)
   - 无 header 时按"同 task_id" + "主题去掉 Re:/Fwd:" 兜底
   - 结果写入 `email_threads` 表,emails 表新增 `thread_id` 字段
2. 前端 `/emails` 页改为"线程视图":
   - 每行一个线程(主题 / 参与者 / 关联 task / 最新消息摘要 / 消息数)
   - 点开展示该线程所有消息时间线
3. **手动操作**:
   - "拆分":选定几条邮件 → 新线程
   - "合并":选两个线程 → 合并 thread_id
4. **失败降级**:
   - 无 header 且无主题规律:新建独立线程(单消息)
   - 归组失败不阻塞邮件入库

## 数据与依赖

- **新表**:`email_threads(id, subject_normalized, task_id NULL, first_at, last_at, message_count, participants JSON)`
- **新字段**:`emails.thread_id`
- **新 API**:
  - `GET /api/emails/threads?taskId=&since=`
  - `GET /api/emails/threads/:id`
  - `POST /api/emails/threads/merge` / `POST /api/emails/threads/:id/split`
- **复用**:`emails`、IMAPPoller(增加 header 解析)
- **WS 事件**:`email_thread:updated`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ emails 表仍是真源;thread 是索引层
- **Unix + 本地优先** ✅ 纯本地
- **默认安全 + 透明操作** ✅ 归组决策可查(每封邮件显示"为什么属于这个线程")可手动改
- **优雅降级** ✅ 归组失败单消息线程,不丢数据
- **Worker Spawn 不动摇** ✅ 不相关

## 开放问题

1. **In-Reply-To 可靠性** — 某些邮件客户端删除 header,只能靠主题兜底;归组错误率需要测定。
2. **主题归一化** — "Re: Re: Re: [Station]" 的去重规则?建议对齐 RFC 5322 Section 3.6.5。
3. **线程与 task 的映射** — 1 task 可能对应 N 线程,反之亦然;UI 如何清晰展示?建议 task 详情页显示所有关联线程。
4. **历史邮件回填** — 启用功能时是否自动分析旧邮件建线程?建议后台慢速回填,可中断。
5. **线程级操作** — 是否支持"对整个线程标已读"?建议暂不做,保持粒度在单邮件。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 邮件量大用户价值高;低频用户感知弱 |
| 落地难度 | 2 | header 解析 + 主题归一化 + UI 分组,核心都不复杂 |
| 风险 | 2 | 归组错误会让邮件"消失"到错误线程;拆分功能可补救 |
| 可降级性 | 5 | 关闭线程视图回到扁平列表,字段保留无副作用 |
| 自我进化属性 | 2 | 信息组织优化;不是学习型 |
