import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import websocket from '@fastify/websocket'
import { z } from 'zod'
import { config } from './config'
import { logger } from './infra/logger'
void logger // 主进程用 pino 实例;Fastify 内部用自己的配置
import { createRepositories, type Repositories } from './repositories'
import { SettingsService } from './services/SettingsService'
import { AuthService } from './services/AuthService'
import { TaskService } from './services/TaskService'
import { EmailService } from './services/EmailService'
import { TaskWorkerPool } from './services/TaskWorkerPool'
import { EmailDigester } from './services/EmailDigester'
import { IMAPPoller } from './services/IMAPPoller'
import { HookReceiver } from './services/HookReceiver'
import { ProjectDiscoveryService } from './services/ProjectDiscoveryService'
import { ProjectIntegrationService } from './services/ProjectIntegrationService'
import { WechatService } from './services/WechatService'
import { createInfra, type Infra } from './infra'
import { SESSION_COOKIE, registerAuthGuard } from './middleware/auth'
import { registerErrorHandler } from './middleware/errorHandler'
import { eventBus } from './infra/eventBus'
import { registerAuthRoutes } from './routes/auth'
import { registerTaskRoutes } from './routes/tasks'
import { registerProjectRoutes } from './routes/projects'
import { registerEmailRoutes } from './routes/emails'
import { registerSettingsRoutes } from './routes/settings'
import { registerSystemRoutes } from './routes/system'
import { registerHookRoutes } from './routes/hook'
import { registerWebSocket } from './routes/ws'
import { registerDashboardRoutes } from './routes/dashboard'
import { registerWorkerRoutes } from './routes/workers'
import { registerIntegrationRoutes } from './routes/integration'
import { registerWechatRoutes } from './routes/wechat'

export interface AppDeps {
  repos: Repositories
  infra: Infra
  settingsSvc: SettingsService
  authSvc: AuthService
  taskSvc: TaskService
  emailSvc: EmailService
  digester: EmailDigester
  workerPool: TaskWorkerPool
  imapPoller: IMAPPoller
  hookReceiver: HookReceiver
  discovery: ProjectDiscoveryService
  integration: ProjectIntegrationService
  wechatSvc: WechatService
}

export function buildDeps(): AppDeps {
  const repos = createRepositories()

  // 启动时崩溃恢复:running → failed
  const recovered = repos.tasks.recoverRunningTasks()
  if (recovered > 0) logger.warn({ recovered }, 'recovered running→failed tasks on startup')

  const settingsSvc = new SettingsService(repos.settings)
  const settings = settingsSvc.load()

  // Station 账号可用时才用真实 infra;否则 mock
  const infra = createInfra({ station: settings.email.station, wechat: settings.wechat })

  const authSvc = new AuthService(
    repos.auth,
    repos.audit,
    () => config.auth.adminPasswordHash,
    () => settingsSvc.get().security.sessionLifetimeHours,
    () => settingsSvc.get().security.maxLoginAttempts,
  )
  const taskSvc = new TaskService(repos)
  const emailSvc = new EmailService(repos, infra, settingsSvc)
  const digester = new EmailDigester(
    emailSvc,
    repos,
    () => settingsSvc.get().behavior.digestWindowMinutes * 60_000,
  )
  const workerPool = new TaskWorkerPool({
    repos,
    infra,
    getMaxSlots: () => settingsSvc.get().behavior.maxConcurrentJobs,
    getTaskTimeoutMs: () => settingsSvc.get().behavior.taskTimeoutMinutes * 60_000,
    onEmailNotify: (task, event) => digester.enqueue(task, event),
    sendTaskReport: async (task, html) => {
      // Claude 输出 <mail-body> 时,跳过 digester 直接发一封 HTML 报告邮件
      const plain = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      await emailSvc.sendTaskNotification({
        projectId: task.projectId,
        taskId: task.id,
        subject: `[Task #${task.id.slice(-6)} Report] ${task.title}`,
        bodyText: plain.slice(0, 2000),
        bodyHtml: html,
      })
    },
  })
  const imapPoller = new IMAPPoller(infra, emailSvc, taskSvc, repos)
  const hookReceiver = new HookReceiver(repos)
  const discovery = new ProjectDiscoveryService(
    repos,
    () => settingsSvc.get().behavior.projectScanIntervalSeconds * 1000,
  )
  const integration = new ProjectIntegrationService(
    repos,
    () => config.auth.hookToken || 'default-token',
    () => config.port,
  )
  const wechatSvc = new WechatService(repos, infra, settingsSvc, taskSvc)

  return {
    repos,
    infra,
    settingsSvc,
    authSvc,
    taskSvc,
    emailSvc,
    digester,
    workerPool,
    imapPoller,
    hookReceiver,
    discovery,
    integration,
    wechatSvc,
  }
}

export async function createApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      process.env.NODE_ENV === 'test'
        ? false
        : {
            level: config.logLevel,
            transport:
              process.env.NODE_ENV !== 'production'
                ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } }
                : undefined,
          },
    trustProxy: false,
    bodyLimit: 10 * 1024 * 1024,
  })

  await app.register(cookie)
  await app.register(websocket)

  registerErrorHandler(app)
  registerAuthGuard(app, deps.authSvc)

  registerAuthRoutes(app, deps)
  registerTaskRoutes(app, deps)
  registerProjectRoutes(app, deps)
  registerEmailRoutes(app, deps)
  registerSettingsRoutes(app, deps)
  registerSystemRoutes(app, deps)
  registerHookRoutes(app, deps)
  registerDashboardRoutes(app, deps)
  registerWorkerRoutes(app, deps)
  registerIntegrationRoutes(app, deps)
  registerWechatRoutes(app, deps)
  registerWebSocket(app, deps)

  // 根路径 - 非 API,只是一个 banner
  app.get('/', async () => ({
    name: 'cc-station-backend',
    version: config.version,
    health: '/api/system/health',
  }))

  return app
}

export async function bootstrap(): Promise<{ app: FastifyInstance; deps: AppDeps }> {
  const deps = buildDeps()
  const app = await createApp(deps)

  // 首次启动:扫描项目 + 装全局 hook
  try {
    await deps.integration.ensureGlobalInstalled()
  } catch (err) {
    logger.warn({ err }, 'ensureGlobalInstalled failed(可能环境无 ~/.claude 目录)')
  }
  await deps.discovery.scan().catch((err) => logger.warn({ err }, 'initial scan failed'))
  deps.discovery.startPeriodic()

  // 启动 Worker Pool(按已发现的活跃项目)
  const activeProjects = deps.repos.projects.findActive()
  deps.workerPool.startAll(activeProjects)

  // IMAP Poller
  await deps.imapPoller.start().catch((err) => logger.warn({ err }, 'imap poller failed to start'))

  // Wechat Service · 真通道下 bot.login() 会阻塞等扫码,绝不能 await
  // · 用户通过 WS(wechat:login)或 GET /api/wechat/qr 拿到二维码后再扫
  void deps.wechatSvc.start().catch((err) => logger.warn({ err }, 'wechat service failed to start'))

  // 桥接所有 backend 事件到 eventBus 广播(WS 层会订阅 '*')
  eventBus.setMaxListeners(200)

  return { app, deps }
}

// 常量 re-export
export { SESSION_COOKIE, z }
