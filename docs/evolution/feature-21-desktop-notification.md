# Feature 21 — desktop-notification-bridge

通过本机系统通知(macOS / Linux / Windows)做即时提示,替代部分邮件场景;完全本地,不走网络。

## 用户故事

1. 作为电脑前的用户,邮件是"远程时的通道",在本机时我只想一个桌面通知 —— 看一眼就知道任务完成。
2. 作为希望减少邮件噪音的用户,希望当 Station UI 或浏览器标签打开时优先用桌面通知替代邮件。
3. 作为严谨用户,我希望所有桌面通知都能回溯(点击跳转到任务详情),且受用户在 OS 层的免打扰设置控制。

## 核心价值

邮件是异步通道,对"人在电脑前"场景过重。浏览器通知需要网页标签开着且用户授权。桌面 OS 通知是最轻的"嘿,完成了"提示。有了这个通道,邮件可以专注于"远程/移动"场景,信噪比显著提升。

## 交互流程

1. Settings 新增 `desktop_notifications` 配置:
   - `enabled`, `events[]`(可选 task_done / task_failed / pulse / budget_warning / ...),`replace_email_when_ui_open`
2. Station 后端通过 Node 子进程调用本机通知 CLI:
   - macOS:`osascript -e 'display notification ...'` 或 `terminal-notifier`(若安装)
   - Linux:`notify-send`
   - Windows:`powershell BurntToast`
3. 通知格式:标题 "Station · 项目 · 结果",正文 "任务标题 + 关键信息",点击动作:打开 `http://127.0.0.1:5174/tasks/:id`
4. **与邮件协作**:若 `replace_email_when_ui_open = true` 且 Station UI 在前台(通过 WS 心跳检测),跳过邮件,只发桌面通知
5. **失败降级**:
   - 本机 CLI 不存在:降级到 UI 页面内 toast
   - Windows / Linux 权限拒绝:退化为 WS 推送
   - 静默时段(F20):不发桌面通知

## 数据与依赖

- **新表**:无(通知是瞬时的,不持久化)
- **Settings 字段**:`desktop_notifications`
- **新 API**:`POST /api/notifications/test-desktop`(验证本机通道可用)
- **新 infra**:`infra/desktopNotifier.ts` 封装 OS 调用
- **WS 事件**:复用 `ui:heartbeat`(判断 UI 是否在前台)
- **外部服务**:无

## 原则自检

- **对齐真实源** ✅ 通知本身是副产物,真源(任务状态)不变
- **Unix + 本地优先** ✅ 纯本机 CLI 调用,零网络依赖
- **默认安全 + 透明操作** ✅ 默认关;每类事件独立开关;OS 级免打扰生效
- **优雅降级** ✅ CLI 不存在 / 权限拒绝都有降级路径
- **Worker Spawn 不动摇** ✅ 通知是任务完成事件的消费者,与调度无关

## 开放问题

1. **Windows 支持** — BurntToast 需要预装 PowerShell 模块,不开箱即用;是否 Windows 默认降级为浏览器通知?
2. **通知点击跳转** — macOS 的点击回调要走 terminal-notifier(非默认安装),否则 osascript 无点击动作。是否要求用户装 terminal-notifier,还是接受"macOS 无点击跳转"?
3. **通知聚合** — 短时间多条通知会炸屏幕。是否在 2 秒内合并(比如"2 个任务完成")?
4. **通知权限检测** — macOS 在系统偏好里可关 Node 的通知权限,如何检测并提示用户打开?
5. **WS 心跳判断 UI 前台** — 浏览器后台标签也保持 WS 连接,如何准确识别"真的在前台"?用 `document.visibilityState` 同步回后端?

## 评审打分自评

| 维度 | 分 | 理由 |
|------|---|------|
| 价值 | 3 | 桌面用户体验提升明显;纯手机/iPad 用户无感 |
| 落地难度 | 3 | 三平台 CLI 差异 + 权限检测是主要工程量 |
| 风险 | 2 | 通知权限问题、跨平台兼容可能有小坑 |
| 可降级性 | 5 | 开关关闭即完全回到邮件/WS 通道 |
| 自我进化属性 | 1 | 纯通道功能,不让 Station 更聪明 |
