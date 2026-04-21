# Stage 5 · Settings + CLI daemon + 打磨

**工时**:1d · **状态**:✅ 已完成

---

## 本阶段目标

把 Station 从"开发模式脚本"打磨成"用户真能安装后常驻运行"的形态。核心是 CLI daemon 跨平台 + 文档 + 小范围收尾。

---

## 关键交付物清单

1. **CLI daemon** —— `claude-station start [--foreground] / stop / status / restart / logs [--follow] / version / help`
2. **跨平台 daemon**(Unix 优先,Windows 兼容)—— `spawn(entry, ['--foreground'], { detached: true, stdio: ['ignore', out, out] })` + `.unref()`
3. **PID + 日志文件管理** —— `~/.claude/station/station.lock` + `station.log`
4. **优雅退出** —— SIGTERM 捕获 → 清 pid 文件 + 停 Worker + flush digester
5. **根级 README.md** —— 安装 / 启动 / mock 模式 / 核心特性 / 常见 FAQ
6. **生产构建** —— `tsup` 打 `dist/cli.js` + `dist/index.js` 单文件

---

## 前置依赖

- Stage 4 DoD 通过
- 无新依赖

---

## 实施子任务(按顺序)

### 1. CLI 主体(0.5d)

重写 `backend/src/cli.ts`:

1. `cmdStart(foreground)`:
   - 检测现有 pid:`readPid() && isAlive(pid)` → 报错 "已在运行"
   - foreground:直接 `bootstrap()` → `app.listen` + 写 pid + 注册 SIGTERM/SIGINT cleanup
   - daemon:`spawn(execPath, [entry, '--foreground'], { detached: true, stdio: [ignore, out, out] })` + `child.unref()` + 写 pid + append log header
2. `cmdStop()`:读 pid → SIGTERM → 最多 10s 轮询 `isAlive` → SIGKILL 兜底 → 清 pid
3. `cmdStatus()`:读 pid → `process.kill(pid, 0)` 检测存活 → 打印状态 / 陈旧 pid 提示
4. `cmdLogs(follow)`:`cat` 或 `spawn('tail', ['-f', LOG_FILE])`
5. `cmdRestart()`:`cmdStop` + sleep 500ms + `cmdStart(false)`
6. `help()`:打印命令清单

### 2. tsup 构建(0.25d)

1. `backend/tsup.config.ts`:
   ```ts
   entry: ['src/index.ts', 'src/cli.ts']
   format: ['esm']
   target: 'node22'
   platform: 'node'
   external: ['better-sqlite3']  // 原生扩展不 bundle
   ```
2. `package.json` 的 `bin` 指向 `./dist/cli.js`
3. build 产物 shebang 由 cli.ts 头的 `#!/usr/bin/env node` 保留

### 3. 根级 README.md(0.25d)

结构:
- 项目简介(一句 + 三个亮点)
- 仓库结构
- 快速启动(含 mock 模式)
- 核心特性对照表
- 与 PRD 对应关系
- 开发流程(type-check / test / build)
- 排错 FAQ(原生依赖 / 密码 / Hook 不生效 / mock 注入)

### 4. 小范围打磨

- `.env.example` 完整字段 + 注释(已在 Stage 0 创建,此处 review 并补遗)
- `frontend/README.md` 补生产构建 + 与 backend 对接方式
- `Settings.vue` 的"保存全部"按钮走 PATCH API;测试连接走 `/api/system/test-email`

---

## 验收标志(DoD)

- [ ] `yarn build` 根级 3 workspace 全部构建成功
- [ ] `backend/dist/cli.js` 可执行,`./dist/cli.js start` 后 daemon 化
- [ ] `./dist/cli.js status` 显示 `🟢 Station 运行中 · pid=... · port=5175 · data=~/.claude/station`
- [ ] `./dist/cli.js stop` 10s 内退出进程,`station.lock` 清空
- [ ] `./dist/cli.js logs --follow` tail -f 日志流
- [ ] 关闭启动终端后 daemon 仍在运行(真正 detached)
- [ ] 优雅退出:`./dist/cli.js stop` 时 running 任务转 failed 'station_stopped',pending 保留
- [ ] README 里照着做的新用户 10 分钟内能跑通 hello-world

---

## 已识别风险与缓解

| 风险 | 缓解 |
|---|---|
| macOS 最新版 spawn detached 偶发异常 | 保留 `--foreground` fallback;系统自启可走 launchd plist |
| Windows `spawn detached` 需 DETACHED_PROCESS 标志(当前代码未加)| Stage 5 标注为 "Unix 优先 / Windows 兼容";真跑 Windows 时加 `windowsHide: true` + DETACHED_PROCESS |
| better-sqlite3 的原生 `.node` 被 tsup bundle 进 dist → 部署失败 | `external: ['better-sqlite3']` 在 tsup.config.ts 确保不 bundle |
| pid 文件陈旧(进程 crash 没清)| `cmdStatus` 检测 `isAlive=false` 时提示"陈旧 pid,运行 stop 清理" |
| log 文件无限增长 | 未做 rotation;后续可接 pino-roll 或 logrotate(Stage 6+ 考虑) |

---

## 留白

- **Windows 真跑测试**(当前只做了 Unix 路径)
- **log rotation**(待用户反馈后再做)
- **`claude-station install-service`** —— systemd / launchd 自启集成(超出 MVP)
- **`claude-station uninstall`** —— 一键移除全局 Hook + 数据目录清理

---

## 对齐 PRD

- §12.2 启动方式(`claude-station start / stop / status / logs`)
- §12.3 开发模式(`yarn workspace X dev`)
- §12.5 首次启动流程(bootstrap)
- §12.6 跨平台差异

---

## 交付链接

- 代码:`backend/src/cli.ts` · `backend/tsup.config.ts` · `README.md`(根)
- 冒烟脚本:`docs/test/smoke.md` § Stage 5
