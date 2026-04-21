# cc-station 故障排查

按"**症状 → 根因 → 动作**"组织,覆盖会话实测过的所有坑。

---

## 1. 登录相关

### 症状:输默认密码 `cc-station` 仍报"密码不正确"

**根因**:`.env` / `.env.local` 里 `STATION_ADMIN_PASSWORD_HASH` 有值但不是 `cc-station` 的 hash。AuthService 只在 hash 为空字符串时才走默认密码 fallback。

**动作**:
```bash
# 方案 A · 清掉 hash 走默认
sed -i '' 's/^STATION_ADMIN_PASSWORD_HASH=.*/STATION_ADMIN_PASSWORD_HASH=/' .env
# 重启 backend

# 方案 B · 重新生成 hash 对应你的密码
node -e "require('bcrypt').hash('你的密码',10).then(h=>console.log(h))"
# 填进 .env.local 的 STATION_ADMIN_PASSWORD_HASH=
```

### 症状:UI 登录成功跳 /dashboard,但所有数据都是 0

**根因**:`App.vue` 根组件 `onMounted` 只在首次 mount 跑一次。未登录时走了 `router.push('/login')` → `return`,没触发 store.load()。登录跳转不重新 mount,store 保持空。

**动作**:已在 `useStationBootstrap` 修复(Login.vue 成功后显式调用)。如再现:
1. 硬刷新 `Cmd+Shift+R`
2. 看 DevTools Network 里有没有 `/api/projects` `/api/tasks` 等 5 条请求
3. 若没,检查 `frontend/src/views/Login.vue` 是否 `await bootstrapStation()`

---

## 2. 前端实时推送

### 症状:新邮件到了后端,前端不自动刷新

**根因**:WebSocket `/ws` 没通过 Vite proxy。

**动作**:确认 `frontend/vite.config.ts` 有:
```ts
proxy: {
  '/api': { target: 'http://127.0.0.1:5175', changeOrigin: true },
  '/ws':  { target: 'ws://127.0.0.1:5175', ws: true, changeOrigin: true },  // ← 必须
}
```
改完 `.config.ts` 需要重启 Vite(`kill $(lsof -ti :5174)` 后 `yarn dev:frontend`),不能靠 HMR。

### 症状:DevTools Console 每 1-2 分钟报 `[ws] error {"isTrusted":true}`

同上,`/ws` proxy 缺失。

---

## 3. 邮件收件

### 症状:真发邮件到 Station 账号,Station 没反应

**根因候选**(按概率排):
1. `STATION_MOCK_IMAP=1` → IMAP 走 mock,不会真拉
2. 真 IMAP 但**邮件内容缺 reply_token** → 被 `missing_reply_token` 拒
3. **from 不在白名单** → 被 `sender_not_allowed` 拒
4. IMAP 连接失败(密码错 / 平台没开 SMTP AUTH)

**动作**:
```bash
# 登录
curl -s --noproxy '*' -c /tmp/cc.jar -X POST -H 'Content-Type: application/json' \
  -d '{"password":"cc-station"}' http://127.0.0.1:5175/api/auth/login

# 看最近 inbound(REJECTED 邮件会标前缀)
curl -s --noproxy '*' -b /tmp/cc.jar 'http://127.0.0.1:5175/api/emails?direction=inbound&limit=5' \
  | python3 -m json.tool

# 看 audit 找拒绝原因
curl -s --noproxy '*' -b /tmp/cc.jar 'http://127.0.0.1:5175/api/system/audit?limit=20' \
  | python3 -m json.tool | grep -i rejected
```

reply_token 值在 `/api/settings` 里:
```bash
curl -s --noproxy '*' -b /tmp/cc.jar http://127.0.0.1:5175/api/settings \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['email']['replyToken'])"
```

把这串贴到邮件正文就能通过 token 校验。

### 症状:`imap · connection closed / reconnect scheduled` 每分钟一次

**根因**:163 的 IMAP IDLE 有服务端 ~60 秒超时,不是 bug 是特性。

**动作**:无需处理。`imapClient.ts` 已实现指数退避重连 + 本地 `processedUids` 兜底,即使 `\Seen` flag 失效也不会重复处理。

### 症状:同一封邮件被 fetch 很多次,但 emails 表只有 1 条

**根因**:163 不认 `\Seen` flag,每次重连都 search 到同一 UID。

**动作**:已处理。`createRealImapClient` 本地维护 `processedUids: Set<string>`,加上 `EmailService.handleIncomingMail` 里 `findByImapUid` 去重。`imap · received` 日志还会重复打(在 processedUids 过滤之前),但 DB 不会脏。

---

## 4. 邮件发件

### 症状:`/api/system/test-email` 返 `smtp: false`

**根因候选**:
1. `.env.local` 的 `STATION_SMTP_PASSWORD` 错或为空
2. SMTP host/port 不匹配(把 gmail 的 smtp 填进 163 等)
3. 邮箱平台没开 SMTP AUTH(见 CLAUDE.md 邮箱兼容性章节)
4. backend 启动时读的是旧值(改了 `.env.local` 没重启)

**动作**:
```bash
# 直接用 nodemailer 绕开 Station 测一次:
cd <repo>/backend && node --input-type=module -e "
import('nodemailer').then(async ({default: nm})=>{
  const t = nm.createTransport({
    host: 'smtp.163.com', port: 465, secure: true,
    auth: {user: '<STATION_ADDRESS>', pass: '<STATION_SMTP_PASSWORD>'},
    logger: true, debug: true,
  })
  try { await t.verify(); console.log('OK') }
  catch (e) { console.error('FAIL', e.message, e.responseCode) }
  finally { t.close() }
})"
```
能连就是 Station 那边配置/启动时序的问题(大概率没重启 backend)。

### 症状:`smtp: true` 但邮件没到目标邮箱

**根因候选**:
1. 被目标邮箱的反垃圾分拣到**垃圾箱**(163 → QQ、163 → Gmail 首次投递常见)
2. `settings.email.user.address` 写错了,发去了别处

**动作**:
1. 去目标邮箱垃圾箱找一次,标"非垃圾"
2. `sqlite3 ~/.claude/station/station.db "SELECT toAddr FROM emails ORDER BY createdAt DESC LIMIT 3"` 核对发往哪里

---

## 5. 任务执行

### 症状:任务 2 秒内 exit 0 但什么都没做

**根因**:`STATION_MOCK_CLAUDE=1`,或 `CLAUDE_BIN` 未配导致 infra fallback 到 mock。

**动作**:
```bash
# .env 检查
grep -E "STATION_MOCK|CLAUDE_BIN" .env

# 应该是:
# STATION_MOCK=0
# STATION_MOCK_CLAUDE=0
# CLAUDE_BIN=/usr/local/bin/claude(或真实路径)

which claude      # 确认 claude 能找到
claude --version  # 确认 claude 自己能跑
```
改完**重启 backend**(.env 不热重载)。

### 症状:真 Claude 跑了但"exit 0,stdout 里只有一句 please authorize 之类"

**根因**:Claude 碰到 bash 白名单外的命令(如 sqlite3 / python3),被 `.claude/settings.local.json` 的权限策略拦截,非交互 `-p` 模式下没人应答 → 礼貌地 exit。

**动作**:已在 `backend/src/infra/spawnClaude.ts` 给 spawn 加了 `--permission-mode bypassPermissions`。若新项目下仍发生,检查该项目 `.claude/settings.local.json` 里有没有 additional deny 规则。

### 症状:任务卡在 pending 永不进 running

**根因候选**:
1. 项目的 Worker 没启(项目 status=`missing` 或 `workerEnabled=false`)
2. 全局并发槽 `min(3, cores-1)` 已被其他任务占满
3. ProjectWorker 循环挂了(看 backend log 有没有 `worker · start`)

**动作**:
```bash
# 看 Worker 池状态
curl -s --noproxy '*' -b /tmp/cc.jar http://127.0.0.1:5175/api/workers | python3 -m json.tool

# 看项目状态
sqlite3 ~/.claude/station/station.db \
  "SELECT id, name, status, workerEnabled FROM projects"

# 强行唤醒(重扫)
curl -s --noproxy '*' -b /tmp/cc.jar -X POST http://127.0.0.1:5175/api/projects/rescan
```

---

## 6. Hook

### 症状:Claude 结束了,task 的 `turns` 表是 0

**根因候选**:
1. 项目 `integrationEnabled=false` → backend HookReceiver 标 `hook.ignored integration_disabled` 不写 turn
2. `cwd` 不在任何受管项目 → `hook.ignored unknown_cwd`
3. `~/.claude/settings.json` 的 Stop hook 被覆盖,notify.js 根本没被调
4. **HookReceiver 现实只存 Stop event name,不读 transcript**(已知缺口,见 docs/session-patch 文档)

**动作**:
```bash
# 看 hook 是否真的收到请求
curl -s --noproxy '*' -b /tmp/cc.jar 'http://127.0.0.1:5175/api/system/audit?limit=20' \
  | python3 -c "import sys,json;[print(e['event'],e.get('detail')) for e in json.load(sys.stdin) if 'hook' in e['event']]"

# 启用集成
curl -s --noproxy '*' -b /tmp/cc.jar \
  -X POST http://127.0.0.1:5175/api/projects/<projectId>/integration/enable

# 重装全局 hook
curl -s --noproxy '*' -b /tmp/cc.jar \
  -X POST http://127.0.0.1:5175/api/integration/global/install

# 检查 ~/.claude/settings.json 的 Stop hook 条目
python3 -c "
import json; d=json.load(open('/Users/timon/.claude/settings.json'))
for h in d.get('hooks',{}).get('Stop',[]):
    print(h.get('_station_managed'), h.get('hooks',[{}])[0].get('command',''))
"
```

### 症状:`~/.claude/settings.json` 的 Stop hook 出现两份(一份带标记一份不带)

**根因**:历史遗留。老版本 Station 装的 hook 没加 `_station_managed` 标记,新版 `ensureGlobalInstalled` 的 filter 按标记清理,看不懂"没标记但命令一样的条目",保留 + 再加一份新的。

**动作**:
```bash
python3 - <<'PY'
import json, pathlib
p = pathlib.Path.home() / '.claude' / 'settings.json'
s = json.loads(p.read_text())
stop = s.get('hooks', {}).get('Stop', [])
def is_legacy(h):
    if h.get('_station_managed'): return False
    cmd = h.get('hooks', [{}])[0].get('command', '')
    return 'station/hook/notify.js' in cmd
s['hooks']['Stop'] = [h for h in stop if not is_legacy(h)]
p.write_text(json.dumps(s, indent=2, ensure_ascii=False) + '\n')
print('cleaned')
PY
```

---

## 7. 端口 / 进程

### 症状:`yarn dev:backend` 报 `EADDRINUSE: 5175`

**动作**:
```bash
for p in $(lsof -ti :5175); do kill $p 2>/dev/null; done
pkill -f "tsx watch" 2>/dev/null
sleep 2
# 再 yarn dev:backend
```

### 症状:backend 改了代码没热重载

**根因**:tsx watch 只监听 TS 文件。改 `.env` / `.env.local` / `package.json` / `tsconfig.json` / `vitest.config.ts` 都不会触发。

**动作**:手动重启(见上)。

---

## 8. 数据

### 症状:想完全清空重来

```bash
# 停 backend(WAL 模式活进程会恢复)
for p in $(lsof -ti :5175); do kill $p; done; sleep 2

# 删库
rm ~/.claude/station/station.db*

# 重启,backend 自动跑 migrations 重建空库
yarn dev:backend
```

### 症状:想清浏览器端 UI 偏好(主题、侧栏)

```js
// DevTools Console
localStorage.removeItem('cc-station:v1:theme')
localStorage.removeItem('cc-station:v1:sidebar-collapsed')
location.reload()
```

### 症状:Session cookie 失效怎么识别

```bash
curl -s --noproxy '*' -b /tmp/cc.jar http://127.0.0.1:5175/api/auth/me
# 返 {"authenticated":false} = cookie 过期 → 重新登录
```

---

## 9. 代理拦截(macOS 常见)

### 症状:任何 curl 到本地都返 502

```bash
# 一次性绕开
curl --noproxy '*' <url>

# 整个 shell session 绕开
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY

# 或在 .zshrc 里永久绕开本地
export NO_PROXY="localhost,127.0.0.1,::1"
```
