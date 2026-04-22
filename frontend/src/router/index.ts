import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

const Login = () => import('@/views/Login.vue')
const Dashboard = () => import('@/views/Dashboard.vue')
const TasksBoard = () => import('@/views/TasksBoard.vue')
const TaskDetail = () => import('@/views/TaskDetail.vue')
const ProjectsManage = () => import('@/views/ProjectsManage.vue')
const ProjectDetail = () => import('@/views/ProjectDetail.vue')
const EmailsList = () => import('@/views/EmailsList.vue')
const EmailDetail = () => import('@/views/EmailDetail.vue')
const EmailCompose = () => import('@/views/EmailCompose.vue')
const WechatList = () => import('@/views/WechatList.vue')
const WechatDetail = () => import('@/views/WechatDetail.vue')
const Settings = () => import('@/views/Settings.vue')
const AuditLog = () => import('@/views/AuditLog.vue')
const DevComponents = () => import('@/views/DevComponents.vue')
const NotFound = () => import('@/views/NotFound.vue')

export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: { name: 'dashboard' } },

  { path: '/login', name: 'login', component: Login, meta: { layout: 'blank' } },

  { path: '/dashboard', name: 'dashboard', component: Dashboard },

  // Kanban 看板 + 模态路由详情 —— 两条路径共用 TasksBoard,详情以 modal 叠加
  { path: '/tasks', name: 'tasks-board', component: TasksBoard },
  { path: '/tasks/full/:id', name: 'task-detail-full', component: TaskDetail, props: true },
  { path: '/tasks/:id', name: 'task-detail', component: TasksBoard, props: true },

  // 邮件 —— /emails/new 必须在 /emails/:id 之前,否则会被误配到 :id=new
  { path: '/emails', name: 'emails', component: EmailsList },
  { path: '/emails/new', name: 'email-compose', component: EmailCompose },
  { path: '/emails/:id', name: 'email-detail', component: EmailDetail, props: true },

  // 微信
  { path: '/wechat', name: 'wechat', component: WechatList },
  { path: '/wechat/:id', name: 'wechat-detail', component: WechatDetail, props: true },

  { path: '/projects', name: 'projects', component: ProjectsManage },
  { path: '/projects/:id', name: 'project-detail', component: ProjectDetail, props: true },

  { path: '/settings', name: 'settings', component: Settings },
  { path: '/settings/audit', name: 'audit-log', component: AuditLog },

  { path: '/dev/components', name: 'dev-components', component: DevComponents },

  { path: '/:catchAll(.*)', name: 'not-found', component: NotFound },
]

export default createRouter({
  history: createWebHistory(),
  routes,
})
