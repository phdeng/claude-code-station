# Feature 30 — email-reply-quickactions

通知邮件里嵌入"一键操作"链接(签名化一次性 URL),让手机收到邮件后不用打开 Station 就能"打回 / 采纳 / 取消 / 续跑"。

## 用户故事

1. 作为通勤中的用户,收到"任务完成"邮件,点一下邮件里的"打回重做"按钮就直接生成一个打回任务,不用登录 UI。
2. 作为收到"失败诊断"邮件的用户(F14 Diagnostician),想点"按建议续跑"→ 自动基于建议创建新任务。
3. 作为严谨用户,每个快捷链接**一次性**且**有过期**(默认 7 天),避免被人重放;我可以在 UI 里看到所有已生成的链接并提前吊销。

## 核心价值

邮件既是通知也是控制点,但当前 Station 邮件只是通知,所有动作要回 UI。手机上打开 UI → 登录 → 找任务 → 操作,这套流程让"远程指挥"变笨重。F30 让简单动作在邮件里直接完成,对"异步远程办公"场景是质的提升。没这个:邮件只是只读标签。

## 交互流程

1. 邮件发出前,根据邮件类型附加 quick_action_tokens:
   - "打回" → token 绑定(task_id + action=rerun)
   - "采纳诊断" → token 绑定(task_id + action=apply_diagnosis)
   - "按建议续跑" → token 绑定(task_id + action=resume_with_suggestion)
   - "取消"(running task) → token 绑定(task_id + action=cancel)
2. 生成签名 URL:`http://127.0.0.1:5175/api/quick/<token>`,嵌入邮件 HTML 作按钮
3. 用户点击 URL:
   - 后端验证 token 未过期、未被使用、签名正确
   - 二次确认页(防误点)→ 用户再点 "确认"
   - 执行对应动作,返回成功页(含 Station UI 跳转链接)
4. **UI 可见性**:Settings 新页"快捷链接"列出所有活跃 token:类型 / 创建时间 / 过期时间 / 用于哪个任务 / 已否使用
5. **失败降级**:
   - STATION_BIND = 127.0.0.1 时 URL 只本机可访,手机需 Tailscale/VPN;UI 提示用户
   - token 验证失败:返回错误页,记录 audit_log

## 数据与依赖

- **新表**:`quick_action_tokens(id, token_hash, action_type, task_id, created_at, expires_at, used_at NULL, issued_in_email_id)`
- **新 API**:
  - `GET /api/quick/:token` — 动作确认页
  - `POST /api/quick/:token/confirm` — 执行
  - `GET /api/quick-tokens`
  - `DELETE /api/quick-tokens/:id`
- **复用**:`emails`(嵌入 URL);EmailService 模板增强
- **WS 事件**:`quick_token:used`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 动作最终仍走现有 API(rerun / cancel),quick URL 只是入口
- **Unix + 本地优先** ✅ 默认绑定 127.0.0.1,手机访问需用户自己解决网络
- **默认安全 + 透明操作** ✅ 一次性 + 过期 + 二次确认 + UI 可吊销 + audit_log 全程
- **优雅降级** ✅ 手机连不上本机时仍能走邮件回复创建任务(原有能力)
- **Worker Spawn 不动摇** ✅ 动作落到现有执行逻辑,不改调度

## 开放问题

1. **127.0.0.1 的根本局限** — URL 手机打不开,除非用 Tailscale。是否提供文档引导?还是做可选的"外部隧道集成"?后者违反本地优先,建议只提供文档。
2. **二次确认还是一次点击** — 两次点击对手机体验差。但"一次点即生效"风险是误点。建议对"非破坏性动作"(打回、续跑)一次确认,"破坏性"(取消)两次。
3. **token 泄漏** — 邮件被转发会泄漏 token。是否绑定发信邮箱(只有从该邮箱点击才生效)?实现复杂,建议纯一次性 + 短过期期(24h)。
4. **失败的 action 处理** — 比如点"按建议续跑",但 Haiku 此时不可用生成不了建议 → 展示错误页,允许用户手动输入 prompt?
5. **与 F03 / F14 的邮件模板深度集成** — 每种邮件模板需要对应一组 quick actions;集中维护还是分散到各邮件生成逻辑?建议集中模板 + action 映射表。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 把邮件从"通知"升级为"控制",极大提升远程场景效率 |
| 落地难度 | 3 | token 签发 + 确认页 + 邮件模板 + 吊销 UI,工程量中等 |
| 风险 | 3 | URL 泄漏 / 误点 / 网络可达性是风险点;靠 token 一次性 + 过期 + 二次确认兜底 |
| 可降级性 | 5 | 关闭后邮件退回纯通知,用户仍可走邮件回复指令 |
| 自我进化属性 | 2 | 交互优化,不是学习型 |
