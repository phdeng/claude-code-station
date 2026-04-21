# cc-station / frontend

Claude Code Station 的 UI 原型 — Vue 3 + Vite + Tailwind v3。

当前阶段:**前端 UI 骨架(完整 11 路由 + Kanban 看板)**,mock 数据 + localStorage 持久化,backend 待接入。

## 启动

```bash
cd frontend
yarn              # 安装依赖
yarn dev          # 开发服 127.0.0.1:5174
yarn build        # 生产构建
yarn preview      # 本地预览构建产物
yarn type-check   # 仅类型检查,不产物
```

访问 <http://127.0.0.1:5174/>。首次访问会自动写入 mock 种子(4 项目 × 24 任务 × 12 邮件 + 审计流水)。

## 技术栈

| 维度 | 选型 |
|---|---|
| 框架 | Vue 3.5 + Composition API + `<script setup>` |
| 语言 | TypeScript 6 |
| 构建 | Vite 8 |
| 样式 | Tailwind CSS v3.4(darkMode: class)+ 手写 CSS variable tokens |
| 状态 | Pinia 3,`@vueuse/core` 的 `useStorage` 持久化到 localStorage |
| 路由 | Vue Router 4 |
| 拖拽 | `vue-draggable-plus`(SortableJS 的 Vue 3/TS 适配) |
| 列表动画 | `@formkit/auto-animate` |
| 图标 | `lucide-vue-next`(按需导入) |
| 字体 | Inter Variable(`@fontsource-variable/inter`) |

## 目录结构

```
src/
├── main.ts                  # 入口 · 挂载 Pinia / Router / 样式
├── App.vue                  # 根 · 根据 meta.layout 决定是否套 AppShell
├── router/                  # 13 条路由(含 /dev/components 组件库)
├── stores/                  # 6 个 Pinia store · 全部持久化
├── composables/             # useTheme / useBreakpoint / useToast / useSeedData / useMultiTab / useHotkey
├── data/mockSeed.ts         # 首次访问写入的种子数据
├── types/                   # Task / Project / Email / Settings 类型定义
├── utils/                   # format (时间 / dayjs) · id (nanoid) · colors (项目色哈希)
├── views/                   # 每条路由一个 view
├── components/
│   ├── kanban/              # KanbanBoard · KanbanColumn · TaskCard · TaskDetailModal · NewTaskDialog · TaskActionsMenu · ColumnEmptyState
│   ├── layout/              # AppShell · Sidebar · TopBar · MobileDrawer
│   └── common/              # Button · IconButton · Badge · Modal · Drawer · Tooltip · EmptyState · ToastStack · SegmentedControl · ThemeToggle · HotkeyCheatsheet
└── styles/
    ├── tokens.css           # 深/浅两套 CSS 变量
    └── main.css             # @tailwind base/components/utilities + @layer 扩展
```

## 数据持久化

所有 store 使用 `useStorage` 自动持久化到 `localStorage` 命名空间 `cc-station:v1:*`:
- `cc-station:v1:tasks` / `:projects` / `:emails` / `:audit` / `:settings` / `:theme` / `:sidebar-collapsed`

### 重置数据

三种方式:
1. **UI**:`/settings` 页面底部 → `重置种子数据` 或 `清空全部数据`
2. **DevTools**:`Application → Local Storage` → 删掉 `cc-station:v1:*` 键 → 刷新
3. **控制台**:`localStorage.clear()` 然后刷新

## 快捷键

按 `?` 打开速查表。核心快捷键(Linear 风序列):

- `g` 然后 `d / t / p / e / s` — 跳到 dashboard / tasks / projects / emails / settings
- `c` — 新建任务
- `/` — 搜索(占位,⌘K 命令面板待实现)
- `Esc` — 关闭弹窗

## Kanban 看板设计要点

- 4 列固定状态:`pending / running / done / failed`
- **拖拽** — `vue-draggable-plus` 同 group 跨列拖动,`@formkit/auto-animate` 处理列内增删
- **列内排序**:紧急优先 → 创建时间降序
- **卡片点击 = 路由跳转**:`router.push /tasks/:id`。URL 改变,Kanban 底层保持挂载,`TaskDetailModal` 以 overlay 渲染。刷新 URL 可直接打开 modal
- **空状态**:每列 lucide 大图标 + 渐变光晕 + 文案
- **移动端**:`< md` 断点下 4 列变横向 snap-scroll,一屏一列;`forceFallback + touchStartThreshold: 5` 处理触屏拖拽

### 已处理的陷阱

- **FOUC** · `index.html` 注入同步脚本,Vue 挂载前读 `cc-station:v1:theme` 并设 `html.dark` 类
- **字体抖动** · 使用 `@fontsource-variable/inter` 单文件 variable 字体
- **多 tab 并发** · `useMultiTab` 通过 `BroadcastChannel` 检测到其他 tab 就 Toast 提示
- **SortableJS × Vue reactivity** · 列的 v-model 是 computed 适配器:`set` 时检测 `task.status !== column` 并调用 `updateStatus`
- **SortableJS × TransitionGroup 残影** · Kanban 列不用 `<TransitionGroup>`,动画交给 SortableJS 内置 FLIP + auto-animate
- **mockSeed 时间老化** · 所有 `createdAt` 相对 `Date.now()` 计算,刷新永远"新鲜"

## 已知 TODO(backend 接入后补齐)

- TaskDetail 的对话历史 + 截图 gallery 需要 WebSocket 推送真实 turn 数据
- `/api/*` 代理到 `127.0.0.1:5175` 已在 `vite.config.ts` 配好,backend 起来即可无缝切
- ⌘K 命令面板
- 邮件正文 markdown 渲染(当前纯文本)
- 发送失败邮件的手动重发 UI

## 与 PRD 的对应关系

| PRD 章节 | 对应实现 |
|---|---|
| §3 数据模型 | `types/*.ts`(字段对齐 `tasks/projects/emails/audit_log/settings` 表) |
| §4 任务状态机 | `stores/tasks.ts` 的 `updateStatus` + Kanban 拖拽 |
| §7 项目严格模式 | `ProjectsManage.vue` 底部的"添加新项目"引导 |
| §8 集成管理 | `ProjectDetail.vue` 的"集成"Tab |
| §10 前端设计 | 整个 `frontend/` |
| §10.6 设计 Token | `src/styles/tokens.css` |
| §12 部署 | `vite.config.ts` 中 `/api` proxy 到 backend:5175 |

## 进入下一阶段

backend 接入时,替换 6 个 store 的内部实现(`useStorage → fetch('/api/...')`),UI 层**零改动**。WebSocket 监听 `/ws` 推送 `task:updated` 等事件自动刷新对应 store。
