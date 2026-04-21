# Stage 0 · Monorepo 脚手架 + shared-types

**工时**:0.5d · **状态**:✅ 已完成

---

## 本阶段目标

从"独立 `frontend/` 原型"升级为标准 monorepo。产出可以同时起前后端 + 共享类型的工作空间;backend 只需 Fastify "hello world" 验证连通。不写业务代码。

---

## 关键交付物清单

1. **根 `package.json`** —— yarn 1 workspaces 声明:`[frontend, backend, packages/*]`;暴露 `dev:backend` / `dev:frontend` / `type-check` 等顶层脚本
2. **`tsconfig.base.json`** —— 三个 workspace 的共享 TS 配置(strict / ES2022 / bundler resolution)
3. **`packages/shared-types/`** —— 独立包,`main: ./src/index.ts`;从前端迁过来的 Task / Project / Email / Settings / AuditLog 等类型
4. **`backend/`** —— Fastify 骨架:`src/config.ts`(env + mock flags)、`src/index.ts`(createServer → /api/system/health)、`src/cli.ts`(占位)、vitest + tsup 配置
5. **`frontend/`** —— 删除独立 lockfile 和 node_modules;修改 `package.json` 加入 workspace;`src/types/index.ts` 改成薄 re-export shared-types
6. **根级 `.env.example` / `.gitignore` / `.prettierrc.json`**

---

## 前置依赖

- Node.js 22+ 可用
- yarn 1.22 已安装
- 已有 `frontend/` 完整原型(不得重写)

---

## 实施子任务(按顺序)

1. **删旧锁**:`rm -rf frontend/node_modules frontend/yarn.lock`
2. **根级配置**:创建 `package.json` / `tsconfig.base.json` / `.env.example` / `.gitignore` / `.prettierrc.json`
3. **shared-types 包**:
   - 创建 `packages/shared-types/{package.json, tsconfig.json}`
   - 从 `frontend/src/types/*.ts` 复制并拆成 `task / project / email / audit / settings` 5 个文件
   - `src/index.ts` 做 barrel re-export
4. **backend 骨架**:
   - 创建 `backend/{package.json, tsconfig.json, tsup.config.ts, vitest.config.ts, .gitignore}`
   - `src/config.ts` 读 `.env` 给出 `port / bindHost / logLevel / dataDir / mock.* / auth.*` 等字段
   - `src/index.ts` 用 Fastify 暴露 `GET /api/system/health` 返回 `{ok,version,uptime,mock,now}` + `GET /` 返回 banner
   - `src/cli.ts` 先占位(只有 start --foreground + version + help)
5. **frontend 调整**:
   - 删 `frontend/src/types/{task,project,email,settings}.ts`
   - `frontend/src/types/index.ts` 改为 `export * from '@cc-station/shared-types'`
   - `frontend/package.json` 加入 workspace,加 `@cc-station/shared-types: "*"` 依赖
6. **首次装包**:根级 `yarn install`,验证 hoisted node_modules
7. **自测**:见 DoD

---

## 验收标志(DoD)

- [ ] `yarn workspaces run type-check` 三个 workspace 全绿
- [ ] `yarn workspace cc-station-backend dev` 启动 → `curl http://127.0.0.1:5175/api/system/health` 返回 `{ok:true,version:"0.3.1",...}`
- [ ] `yarn workspace cc-station-frontend dev` 启动 → 浏览器打开 5174 原型仍然可用
- [ ] Vite 代理生效:`curl http://127.0.0.1:5174/api/system/health` 与直连后端同响应
- [ ] `ls node_modules/@cc-station/` 看到 `shared-types` 软链接(workspace hoist)

---

## 已识别风险与缓解

| 风险 | 缓解 |
|---|---|
| yarn 1 对 TS source 的 workspace 解析能否正常 | `exports` 字段写明 `types: ./src/index.ts`,Vite/tsx/vitest 都能直接消费 `.ts` 源码,无需 build 步骤 |
| frontend 历史 yarn.lock 与根 lock 冲突 | 删前端独立 lockfile,根级重装 |
| TS 6 + vue-tsc 新组合兼容问题 | 开发中先用 `~6.0.2`,出问题可降到 5.x |
| Fastify 5 + logger pino 实例传参 | test 环境传 `logger: false`,dev/prod 传 options 对象 |

---

## 对齐 PRD

- §10.1 前端选型 → 沿用
- §附录 B 目录结构 → 对齐,但 `packages/shared-types` 为新增(PRD 未强制)
- §15.1 后端技术栈 → 对齐

---

## 交付链接

- 实际代码:`cc-station/package.json`、`cc-station/packages/shared-types/`、`cc-station/backend/`(骨架部分)
- 冒烟脚本:`docs/test/smoke.md` § Stage 0
