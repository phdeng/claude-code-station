# Feature 31 — remote-upload-staging

邮件附件(截图 / 日志文件 / 文档)入 Station 作为"收件材料",可在后续任务里直接引用。

## 用户故事

1. 作为在手机上发现 bug 截图的用户,我想发一封邮件带截图到 Station,后续新建任务时直接"引用这张截图"而不用去本地找文件再上传。
2. 作为需要 Claude 分析错误日志的用户,希望邮件里附 log.txt,Station 收下后在 prompt 里可引用 `{{attachment:log-2026-04-21.txt}}`,Claude 直接读取。
3. 作为存储敏感的用户,希望所有附件都明确标过期 / 可手动删除 / 有容量上限。

## 核心价值

当前 Station 收邮件只处理正文,附件丢弃。手机用户遇到问题想"把这张截图给 Claude 看" 没有通路。附件存储让"从手机指挥"有了文件维度,完整打通。没这个:用户要么先同步到笔记本再用,要么口头描述。

## 交互流程

1. IMAPPoller 处理邮件时:
   - 遇到附件(whitelist 扩展名:png / jpg / txt / md / log / json / diff),下载到 `~/.claude/station/attachments/<email-id>/`
   - 入 `email_attachments` 表,关联 email_id + 文件元数据
   - 单附件最大 20MB(可配),总额度 1GB(可配)
2. 任务创建 UI 新增"附件"区:
   - 选"从收件附件引用"→ 弹出最近 30 条 email 附件列表
   - 选中的附件路径拼到 prompt 作 `[ATTACHMENT:<relative-path>]` 标记,Claude 可读
3. **附件管理页** `/attachments`:
   - 列表 / 删除 / 下载 / 搜索(按文件名/邮件主题)
   - 容量使用条
4. **失败降级**:
   - 附件超大或类型不允许:拒收,回信告知用户并给原因
   - 磁盘配额超限:拒收新附件,提醒用户清理
5. **隐私**:附件不外发,只在本机使用;任务完成后可选"清理与任务关联的未引用附件"

## 数据与依赖

- **新表**:`email_attachments(id, email_id, filename, stored_path, size_bytes, mime_type, received_at, expires_at, referenced_by_task_ids JSON)`
- **新 API**:
  - `GET /api/attachments?since=&emailId=`
  - `POST /api/attachments/:id/reference` — 关联到任务
  - `DELETE /api/attachments/:id`
- **新 infra**:附件文件系统管理(路径约定 + 清理 cron)
- **复用**:`emails`、IMAPPoller
- **WS 事件**:`attachment:received`
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 附件是邮件的真实部分,不是 Station 编造;存储即为真源
- **Unix + 本地优先** ✅ 本地磁盘 + SQLite 索引;不上传云
- **默认安全 + 透明操作** ✅ 白名单扩展名;容量上限;过期清理可配;审计记录
- **优雅降级** ✅ 拒收时回信告知;配额超限 UI 明显提示
- **Worker Spawn 不动摇** ✅ 附件是 prompt 前缀的扩展,Worker 行为不变

## 开放问题

1. **类型白名单** — png/jpg/txt 好判断,但 binary 文件(如二进制 log)也需要?建议基于 MIME + 文件头,而非仅扩展名。
2. **附件预览** — UI 是否内嵌图片预览?是否渲染 Markdown?建议图片内嵌,txt/md/json 文本块展示。
3. **安全扫描** — 是否接入 ClamAV 等本地病毒扫描?引入依赖,建议可选。
4. **附件到期策略** — 默认 30 天过期;被引用到的任务是否延长过期?建议是,引用后永不自动清理,除非用户手动删。
5. **Claude 如何读附件** — prompt 里 `[ATTACHMENT:path]` 标记,Claude CLI 是否原生理解?若不理解,是否 Worker spawn 时把附件内容嵌入 prompt?后者会超 token;建议让 Claude 自己用 read 工具。

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 4 | 打通手机场景的文件维度,对远程用户是"从不可能变可能" |
| 落地难度 | 3 | IMAP 附件 + 存储 + UI + Claude 集成多点接触 |
| 风险 | 3 | 文件系统扩容 / 恶意文件 / 配额管理是现实风险 |
| 可降级性 | 4 | 关闭功能后附件丢弃(或保留不索引),不影响其他模块 |
| 自我进化属性 | 2 | 交互扩展,不是学习型 |
