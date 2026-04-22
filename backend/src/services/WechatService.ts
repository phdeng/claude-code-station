import { promises as fs } from 'node:fs'
import type {
  EmailClassification,
  Task,
  WechatMessage,
  WechatLoginStatus,
  WechatSendStatus,
} from '@cc-station/shared-types'
import type { Repositories } from '../repositories'
import type { Infra } from '../infra'
import type { IncomingWechat } from '../infra/wechatClient'
import type { SettingsService } from './SettingsService'
import type { TaskService } from './TaskService'
import { eventBus } from '../infra/eventBus'
import { logger } from '../infra/logger'
import { newId } from '../utils/id'

interface PendingPlan {
  draftMsgId: string
  projectId: string
  title: string
  cleanedPrompt: string
  urgency: 'urgent' | 'normal'
  plan: string
  classification: EmailClassification
  createdAt: number
}

const CONFIRM_RE = /^(确认|确定|确认执行|开始|执行|好|好的|行|ok|okay|yes|y|go|可以|同意|对)[。.\s!]*$/i
const REJECT_RE = /^(取消|不用|不要|算了|不|no|cancel|停|废弃|算)[。.\s!]*$/i
const PENDING_TTL_MS = 30 * 60 * 1000

/** 微信单条消息字符上限的安全值(iLink 实测 ~3500,留余量避免 emoji/unicode 超) */
const MAX_WECHAT_CHARS = 3000
/** 两段之间的节流,给 iLink 和微信客户端喘息时间 */
const SEGMENT_DELAY_MS = 250
/** LLM 可以用"一行全 `---`"作为逻辑分段符,safeSendText 会据此拆多条发 */
const SEGMENT_SEPARATOR_RE = /\n\s*-{3,}\s*\n/g

/**
 * 拆分一条长回复为多条微信消息:
 *   1. 按 LLM 显式插入的 `\n---\n` 做逻辑切段
 *   2. 每段仍 > MAX_WECHAT_CHARS 则按字符数硬切
 *   3. 最终 > 1 段时,每段加 `[i/N] ` 前缀便于阅读
 */
export function splitForWechat(raw: string): string[] {
  const trimmed = raw.trim()
  if (!trimmed) return []
  const logical = trimmed
    .split(SEGMENT_SEPARATOR_RE)
    .map((s) => s.trim())
    .filter(Boolean)
  const chunks: string[] = []
  for (const seg of logical) {
    if (seg.length <= MAX_WECHAT_CHARS) {
      chunks.push(seg)
    } else {
      for (let i = 0; i < seg.length; i += MAX_WECHAT_CHARS) {
        chunks.push(seg.slice(i, i + MAX_WECHAT_CHARS))
      }
    }
  }
  if (chunks.length <= 1) return chunks
  return chunks.map((c, i) => `[${i + 1}/${chunks.length}] ${c}`)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface WechatStatusSnapshot {
  status: WechatLoginStatus
  loggedInUserId?: string
  lastOnlineAt?: number
  lastError?: string
  isMocked: boolean
  qr?: { url: string; expiresAt: number }
  /** 待回复的消息数量(含正在处理的那一条)· 全局单消费者 */
  replyQueueLength: number
}

const REPLAY_MAX_AGE_MS = 2 * 60 * 60 * 1000 // 启动时最多往前补 2 小时

export class WechatService {
  private loginStatus: WechatLoginStatus = 'logged_out'
  private lastQr?: { url: string; expiresAt: number }
  private lastOnlineAt?: number
  private loggedInUserId?: string
  private lastError?: string
  private started = false
  /** 按 wxUserId 存的待确认任务规划 · 单用户最多一条 */
  private readonly pendingPlans = new Map<string, PendingPlan>()
  /** 全局回复池:所有 wxUserId 共用一个 FIFO,单一消费者每次只处理一条 */
  private readonly replyQueue: WechatMessage[] = []
  /** 消费者运行标志 · 幂等 · 为 true 时 enqueue 只入队,不再起新 worker */
  private replyWorkerRunning = false
  /** 去重:inbound id 已入队就不再重复入队(replay × SDK 竞态保护) */
  private readonly queuedIds = new Set<string>()

  constructor(
    private repos: Repositories,
    private infra: Infra,
    private settingsSvc: SettingsService,
    private taskSvc: TaskService,
  ) {}

  async start(): Promise<void> {
    if (this.started) return
    const settings = this.settingsSvc.get()
    // 若未启用且非 mock,静默不启动
    if (!settings.wechat.enabled && !this.infra.isMocked.wechat) {
      logger.info('wechat · disabled (settings.wechat.enabled=false)')
      this.setStatus('logged_out')
      return
    }

    this.started = true
    this.setStatus('awaiting_scan')

    try {
      await this.infra.wechat.start(
        async (m) => {
          try {
            await this.handleIncomingWechat(m)
          } catch (err) {
            logger.error({ err, wxUserId: m.wxUserId }, 'wechat · handler threw')
          }
        },
        {
          onQr: (url, expiresAt) => {
            this.lastQr = { url, expiresAt }
            this.setStatus('awaiting_scan', { qrUrl: url, expiresAt })
          },
          onScanned: () => {
            this.setStatus('awaiting_scan')
          },
          onOnline: (userId) => {
            this.loggedInUserId = userId
            this.lastOnlineAt = Date.now()
            this.lastQr = undefined
            this.setStatus('online', { userId })
            // 链路一上线就把之前漏回复的 inbound 补到池里
            void this.replayUnreplied().catch((err) =>
              logger.warn({ err }, 'wechat · replayUnreplied failed'),
            )
          },
          onExpired: () => {
            this.lastQr = undefined
            this.setStatus('awaiting_scan')
          },
          onError: (err) => {
            this.lastError = err instanceof Error ? err.message : String(err)
            this.setStatus('error')
            logger.warn({ err: this.lastError }, 'wechat · error event')
          },
        },
      )
      logger.info({ isMocked: this.infra.isMocked.wechat }, 'wechat · started')
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err)
      this.setStatus('error')
      logger.warn({ err: this.lastError }, 'wechat · start failed(继续降级,不阻塞主进程)')
      this.started = false
    }
  }

  async stop(): Promise<void> {
    if (!this.started) return
    this.started = false
    await this.infra.wechat.stop().catch(() => {})
    this.setStatus('offline')
  }

  getStatus(): WechatStatusSnapshot {
    return {
      status: this.loginStatus,
      loggedInUserId: this.loggedInUserId,
      lastOnlineAt: this.lastOnlineAt,
      lastError: this.lastError,
      isMocked: this.infra.isMocked.wechat,
      qr: this.lastQr,
      replyQueueLength: this.replyQueue.length + (this.replyWorkerRunning ? 1 : 0),
    }
  }

  private setStatus(
    status: WechatLoginStatus,
    extra: { qrUrl?: string; expiresAt?: number; userId?: string } = {},
  ) {
    this.loginStatus = status
    eventBus.emitTyped('wechat:login', { status, ...extra })
  }

  /**
   * 入件处理 · 瘦身版:
   *   - 白名单/危险词检查 · 持久化 inbound 行 · 推进全局回复池 · **立即返回**
   *   - 实际分类/回复全部交给 replyWorker 串行消费
   */
  async handleIncomingWechat(
    m: IncomingWechat,
  ): Promise<'rejected' | 'queued' | 'duplicate'> {
    const settings = this.settingsSvc.get()
    const { wechat, security } = settings
    const msgId = newId('wxm')
    const base: WechatMessage = {
      id: msgId,
      direction: 'inbound',
      wxUserId: m.wxUserId,
      type: m.type,
      text: m.text,
      contextToken: m.contextToken,
      quotedMessageId: m.quotedMessageId,
      createdAt: m.timestamp,
    }

    // 1) 白名单
    const allowed = new Set(
      [wechat.user.wxUserId, ...wechat.allowedWxIds].filter((x) => !!x),
    )
    if (allowed.size === 0 || !allowed.has(m.wxUserId)) {
      this.storeRejected(base, 'sender_not_allowed')
      this.repos.audit.log('email.rejected', { reason: 'wechat_sender_not_allowed', from: m.wxUserId })
      return 'rejected'
    }

    // 2) 危险词
    const hay = m.text.toLowerCase()
    const bad = security.dangerousKeywords.find((w) => hay.includes(w.toLowerCase()))
    if (bad) {
      this.storeRejected(base, 'dangerous_keyword')
      this.repos.audit.log('email.rejected', { reason: 'wechat_dangerous_keyword', word: bad, from: m.wxUserId })
      return 'rejected'
    }

    // 3) 持久化 + 广播 · 让 UI 立刻看到"待回复"
    this.repos.wechatMessages.insert(base)
    const stored = this.repos.wechatMessages.findById(msgId)
    if (stored) {
      eventBus.emitTyped('wechat:received', { message: stored })
      this.enqueueReply(stored)
    }
    return 'queued'
  }

  /** 把一条 inbound 扔进全局回复池 · 幂等去重 · 自动拉起 worker */
  private enqueueReply(inbound: WechatMessage) {
    if (this.queuedIds.has(inbound.id)) return
    this.queuedIds.add(inbound.id)
    this.replyQueue.push(inbound)
    this.emitQueueEvent()
    void this.runReplyWorker()
  }

  /** 启动时扫库补未回复的 inbound · 依次入池 · onOnline 调用一次 */
  async replayUnreplied(): Promise<number> {
    const since = Date.now() - REPLAY_MAX_AGE_MS
    const pending = this.repos.wechatMessages.findUnrepliedInbound(since)
    for (const m of pending) this.enqueueReply(m)
    if (pending.length) {
      logger.info({ count: pending.length }, 'wechat · replayed unreplied inbound into reply queue')
    }
    return pending.length
  }

  /** 单消费者循环:一次从池头拿一条处理完再下一条 */
  private async runReplyWorker(): Promise<void> {
    if (this.replyWorkerRunning) return
    this.replyWorkerRunning = true
    try {
      while (this.replyQueue.length) {
        const inbound = this.replyQueue.shift()!
        this.queuedIds.delete(inbound.id)
        this.emitQueueEvent()
        try {
          await this.processReply(inbound)
        } catch (err) {
          logger.error(
            { err, inboundId: inbound.id, wxUserId: inbound.wxUserId },
            'wechat · processReply crashed · leave inbound待回复,下次启动会补',
          )
        }
      }
    } finally {
      this.replyWorkerRunning = false
    }
  }

  /** 实际生成并发送回复 · 无 enqueue/insert 责任,只操作已存在的 inbound 行 */
  private async processReply(inbound: WechatMessage): Promise<void> {
    const settings = this.settingsSvc.get()
    const { wechat } = settings
    const replyTo = { replyTo: inbound.id }

    // a) pending 规划 · 确认/取消
    const pending = this.takePending(inbound.wxUserId)
    if (pending) {
      const trimmed = inbound.text.trim()
      if (CONFIRM_RE.test(trimmed)) {
        const task = this.taskSvc.createTask({
          title: pending.title,
          prompt: pending.cleanedPrompt,
          projectId: pending.projectId,
          urgency: pending.urgency,
          source: 'wechat',
          sourceWechatMessageId: pending.draftMsgId,
        })
        await this.safeSendText(
          inbound.wxUserId,
          `✅ 已加入任务池 · #${task.id.slice(-6)} ${pending.title}\n⏳ 执行中,完成后我会把结果发给你。`,
          replyTo,
        )
        logger.info({ draftMsgId: pending.draftMsgId, taskId: task.id }, 'wechat · pending plan confirmed')
        return
      }
      if (REJECT_RE.test(trimmed)) {
        await this.safeSendText(inbound.wxUserId, '好的,这次不执行了。', replyTo)
        logger.info({ draftMsgId: pending.draftMsgId }, 'wechat · pending plan cancelled')
        return
      }
      // 非确认/取消 → 旧规划作废,告知用户后走新流程
      await this.safeSendText(inbound.wxUserId, '(上一条规划已作废,开始处理新消息…)')
    }

    // b) 即时 ack · classify / chat / plan 要几秒
    await this.safeSendText(inbound.wxUserId, '思考中 ......')

    // c) classify
    const activeProjects = this.repos.projects.findActive()
    if (!activeProjects.length) {
      await this.safeSendText(
        inbound.wxUserId,
        '当前没有可用项目,请先在 Station 添加或激活一个项目。',
        replyTo,
      )
      return
    }

    let classification: EmailClassification
    try {
      classification = await this.infra.anthropic.classify({
        subject: `[wechat from ${inbound.wxUserId}]`,
        body: inbound.text,
        knownProjects: activeProjects.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          tags: p.tags,
        })),
      })
    } catch (err) {
      logger.warn({ err }, 'wechat · classify failed')
      await this.safeSendText(inbound.wxUserId, '抱歉,识别意图时出错了。请稍后再试一次。', replyTo)
      return
    }

    const project =
      (classification.projectHint && this.repos.projects.findById(classification.projectHint)) ||
      activeProjects[0]

    this.repos.wechatMessages.updateContext(inbound.id, project.id, classification)
    const refreshed = this.repos.wechatMessages.findById(inbound.id)
    if (refreshed) eventBus.emitTyped('wechat:received', { message: refreshed })

    // d) 分发
    const isChatIntent =
      classification.taskType === 'deep_question' ||
      classification.taskType === 'question' ||
      classification.taskType === 'ambiguous'

    if (isChatIntent) {
      let reply: string | undefined

      // deep 分支:在项目 cwd 里跑只读 claude -p,能读 CLAUDE.md / docs / .claude/memory
      if (classification.taskType === 'deep_question') {
        try {
          reply = await this.infra.anthropic.deepChatReply({
            userText: inbound.text,
            project: { name: project.name, path: project.path },
            botName: wechat.station.botNickname,
          })
          logger.info(
            { inboundId: inbound.id, projectId: project.id },
            'wechat · deep chat replied',
          )
        } catch (err) {
          logger.warn(
            { err, projectId: project.id },
            'wechat · deepChatReply failed · fallback to shallow chatReply',
          )
          // reply 仍为 undefined,下面的 shallow 分支会兜底
        }
      }

      // shallow 分支(deep 失败时也走这里)· Haiku + DB 上下文
      if (reply === undefined) {
        try {
          reply = await this.infra.anthropic.chatReply({
            userText: inbound.text,
            botName: wechat.station.botNickname,
            context: {
              projects: activeProjects.map((p) => ({
                id: p.id,
                name: p.name,
                description: p.description,
                tags: p.tags,
              })),
              recentTasks: this.repos.tasks
                .findAll()
                .slice(0, 20)
                .map((t) => ({
                  id: t.id,
                  title: t.title,
                  projectId: t.projectId,
                  status: t.status,
                })),
              stationInfo: { loggedInUserId: this.loggedInUserId },
            },
          })
        } catch (err) {
          logger.warn({ err }, 'wechat · chatReply failed')
          reply = '抱歉,处理你的消息时出错了。'
        }
      }

      await this.safeSendText(inbound.wxUserId, reply || '(空回复)', replyTo)
      logger.info(
        { inboundId: inbound.id, wxUserId: inbound.wxUserId, taskType: classification.taskType },
        'wechat · chat replied',
      )
      return
    }

    // new_task / rerun — 生成规划,暂存,回复用户等确认
    let plan: string
    try {
      plan = await this.infra.anthropic.planTask({
        userText: classification.cleanedPrompt || inbound.text,
        project: { name: project.name, description: project.description, tags: project.tags },
        title: classification.title,
      })
    } catch (err) {
      logger.warn({ err }, 'wechat · planTask failed · fallback')
      plan = '1. 理解需求\n2. 实施必要改动\n3. 运行必要验证\n4. 汇报结果'
    }

    this.pendingPlans.set(inbound.wxUserId, {
      draftMsgId: inbound.id,
      projectId: project.id,
      title: classification.title,
      cleanedPrompt: classification.cleanedPrompt || inbound.text,
      urgency: classification.urgency,
      plan,
      classification,
      createdAt: Date.now(),
    })

    const flag = classification.urgency === 'urgent' ? '⚡ ' : ''
    await this.safeSendText(
      inbound.wxUserId,
      `📋 ${flag}规划 · ${classification.title}\n项目: ${project.name}\n\n${plan}\n\n回复「确认」开始执行,「取消」放弃。`,
      replyTo,
    )
    logger.info(
      { inboundId: inbound.id, wxUserId: inbound.wxUserId, projectId: project.id, taskType: classification.taskType },
      'wechat · plan pending confirmation',
    )
  }

  private emitQueueEvent() {
    // 通过 login 通道捎带 queueLength · 前端 store 直接读字段
    eventBus.emitTyped('wechat:login', {
      status: this.loginStatus,
      userId: this.loggedInUserId,
      replyQueueLength: this.replyQueue.length + (this.replyWorkerRunning ? 1 : 0),
    })
  }

  /** 取出并移除某 wxUserId 的 pending 规划;超过 TTL 自动失效 */
  private takePending(wxUserId: string): PendingPlan | undefined {
    const p = this.pendingPlans.get(wxUserId)
    if (!p) return undefined
    if (Date.now() - p.createdAt > PENDING_TTL_MS) {
      this.pendingPlans.delete(wxUserId)
      return undefined
    }
    this.pendingPlans.delete(wxUserId)
    return p
  }

  /** 任务生命周期通知(started/done/failed)· 纯文本简短 */
  async notifyTaskEvent(task: Task, event: 'started' | 'done' | 'failed'): Promise<void> {
    const target = this.routeTarget(task)
    if (!target) return
    const label = event === 'started' ? '🚀 开始' : event === 'done' ? '✅ 完成' : '❌ 失败'
    const text = `${label} · #${task.id.slice(-6)} ${task.title}`
    await this.safeSendText(target, text, { task })
  }

  /**
   * 任务完成的 HTML 报告 · 降级为 markdown 发文本 · 截图单独发 image
   * 对齐 EmailService.sendTaskNotification 的语义。
   */
  async sendTaskReport(task: Task, html: string, shots: string[] = []): Promise<void> {
    const target = this.routeTarget(task)
    if (!target) return
    const md = htmlToMarkdownSafe(html)
    await this.safeSendText(target, md, { task })
    for (const shot of shots) {
      try {
        const buf = await fs.readFile(shot)
        await this.safeSendImage(target, buf, task)
      } catch (err) {
        logger.warn({ err, shot, taskId: task.id }, 'wechat · send image failed')
      }
    }
  }

  private routeTarget(task: Task): string | undefined {
    if (task.sourceWechatMessageId) {
      const src = this.repos.wechatMessages.findById(task.sourceWechatMessageId)
      if (src) return src.wxUserId
    }
    const u = this.settingsSvc.get().wechat.user.wxUserId
    return u || undefined
  }

  private async safeSendText(
    userId: string,
    text: string,
    opts: { task?: Task; replyTo?: string } = {},
  ): Promise<string> {
    const chunks = splitForWechat(text)
    if (!chunks.length) return ''

    let firstMsgId = ''
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]
      const msgId = newId('wxm')
      const record: WechatMessage = {
        id: msgId,
        direction: 'outbound',
        wxUserId: userId,
        type: 'text',
        text: chunk,
        projectId: opts.task?.projectId,
        taskId: opts.task?.id,
        sendStatus: 'queued',
        createdAt: Date.now(),
      }
      this.repos.wechatMessages.insert(record)
      // 只在首段触发"已回复"标记 · UI 链接跳首段即可
      if (i === 0) {
        firstMsgId = msgId
        if (opts.replyTo) {
          this.repos.wechatMessages.markReplied(opts.replyTo, msgId)
          const inbound = this.repos.wechatMessages.findById(opts.replyTo)
          if (inbound) eventBus.emitTyped('wechat:received', { message: inbound })
        }
      }
      try {
        await this.infra.wechat.sendText(userId, chunk)
        this.repos.wechatMessages.updateSendStatus(msgId, 'sent')
        this.emitSent(msgId, 'sent')
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err)
        this.repos.wechatMessages.updateSendStatus(msgId, 'failed', errMsg)
        this.emitSent(msgId, 'failed')
        logger.warn(
          { err: errMsg, userId, segment: `${i + 1}/${chunks.length}` },
          'wechat · sendText segment failed · 放弃后续分段',
        )
        break // 中断整段 · 用户看到半截比看到错位的后半截要好
      }
      if (i < chunks.length - 1) await sleep(SEGMENT_DELAY_MS)
    }
    return firstMsgId
  }

  private async safeSendImage(userId: string, data: Buffer, task?: Task): Promise<void> {
    const msgId = newId('wxm')
    const record: WechatMessage = {
      id: msgId,
      direction: 'outbound',
      wxUserId: userId,
      type: 'image',
      text: `[image ${data.byteLength} bytes]`,
      projectId: task?.projectId,
      taskId: task?.id,
      sendStatus: 'queued',
      createdAt: Date.now(),
    }
    this.repos.wechatMessages.insert(record)
    try {
      await this.infra.wechat.sendImage(userId, data)
      this.repos.wechatMessages.updateSendStatus(msgId, 'sent')
      this.emitSent(msgId, 'sent')
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err)
      this.repos.wechatMessages.updateSendStatus(msgId, 'failed', errMsg)
      this.emitSent(msgId, 'failed')
      logger.warn({ err: errMsg, userId }, 'wechat · sendImage failed')
    }
  }

  /** UI 手动发件入口 · 对齐 EmailService.sendTaskNotification 的强约束 */
  async sendManual(input: {
    projectId: string
    taskId: string
    wxUserId: string
    text: string
  }): Promise<{ id: string; ok: boolean; error?: string }> {
    const task = this.repos.tasks.findById(input.taskId)
    if (!task) return { id: '', ok: false, error: 'task_not_found' }
    if (task.projectId !== input.projectId) return { id: '', ok: false, error: 'task_project_mismatch' }

    const msgId = newId('wxm')
    const record: WechatMessage = {
      id: msgId,
      direction: 'outbound',
      wxUserId: input.wxUserId,
      type: 'text',
      text: input.text,
      projectId: input.projectId,
      taskId: input.taskId,
      sendStatus: 'queued',
      createdAt: Date.now(),
    }
    this.repos.wechatMessages.insert(record)
    try {
      await this.infra.wechat.sendText(input.wxUserId, input.text)
      this.repos.wechatMessages.updateSendStatus(msgId, 'sent')
      this.emitSent(msgId, 'sent')
      return { id: msgId, ok: true }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err)
      this.repos.wechatMessages.updateSendStatus(msgId, 'failed', errMsg)
      this.emitSent(msgId, 'failed')
      return { id: msgId, ok: false, error: errMsg }
    }
  }

  private emitSent(messageId: string, status: WechatSendStatus) {
    eventBus.emitTyped('wechat:sent', { messageId, status })
  }

  private storeRejected(base: WechatMessage, reason: string) {
    this.repos.wechatMessages.insert({
      ...base,
      text: `[REJECTED:${reason}] ${base.text}`,
    })
  }
}

/**
 * 最小 HTML → Markdown 转换 · 无第三方依赖
 * 覆盖:h1-6 / p / br / ul / ol / li / a / strong / em / code / pre / img
 * 其它标签 strip 保留 innerText。
 */
export function htmlToMarkdownSafe(html: string): string {
  let s = html

  // 移除 script / style 整块
  s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')

  // 标题
  s = s.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
  s = s.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
  s = s.replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, '\n#### $1\n')

  // 段落与换行
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
  s = s.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1\n\n')

  // 链接
  s = s.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')

  // 图片(内容已被 sendImage 单独发)
  s = s.replace(/<img[^>]+src=["']([^"']+)["'][^>]*\/?>/gi, '[图片: $1]')

  // 强调
  s = s.replace(/<(strong|b)>([\s\S]*?)<\/(strong|b)>/gi, '**$2**')
  s = s.replace(/<(em|i)>([\s\S]*?)<\/(em|i)>/gi, '*$2*')

  // 代码块
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, '\n```\n$1\n```\n')
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')

  // 列表
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
  s = s.replace(/<\/?(ul|ol)[^>]*>/gi, '\n')

  // 剥离其它所有标签
  s = s.replace(/<[^>]+>/g, '')

  // 解码常见实体
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")

  // 压缩空白
  s = s.replace(/\n{3,}/g, '\n\n').trim()

  return s
}
