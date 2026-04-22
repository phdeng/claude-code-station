import Anthropic from '@anthropic-ai/sdk'
import type { EmailClassification } from '@cc-station/shared-types'
import { logger } from './logger'

export interface ClassifyInput {
  subject: string
  body: string
  knownProjects: Array<{ id: string; name: string; description?: string; tags?: string[] }>
  recentTasks?: Array<{ id: string; title: string; projectId: string; status: string }>
}

export interface ChatReplyInput {
  userText: string
  botName?: string
  /** 可选上下文 · 让 Haiku 能答"项目列表 / 任务状态"类问题 */
  context?: {
    projects?: Array<{ id: string; name: string; description?: string; tags?: string[] }>
    recentTasks?: Array<{ id: string; title: string; projectId: string; status: string }>
    stationInfo?: { loggedInUserId?: string; version?: string }
  }
}

/**
 * 把 ChatReplyInput 的 context 渲染成 XML-ish 片段拼到 userText 前。
 * 空 context 时原样返回,让 Haiku 按纯聊天回。
 */
export function buildChatUserMessage(input: ChatReplyInput): string {
  const ctx = input.context
  if (!ctx) return input.userText
  const parts: string[] = []
  if (ctx.projects?.length) {
    const lines = ctx.projects
      .map(
        (p) =>
          `- ${p.id} · ${p.name}${p.description ? ' · ' + p.description : ''}${p.tags?.length ? ' [' + p.tags.join(',') + ']' : ''}`,
      )
      .join('\n')
    parts.push(`<projects>\n${lines}\n</projects>`)
  }
  if (ctx.recentTasks?.length) {
    const lines = ctx.recentTasks
      .map((t) => `- #${t.id.slice(-6)} · ${t.title} · ${t.status}`)
      .join('\n')
    parts.push(`<recent_tasks>\n${lines}\n</recent_tasks>`)
  }
  if (ctx.stationInfo?.loggedInUserId) {
    parts.push(
      `<bot>\nloggedInUserId: ${ctx.stationInfo.loggedInUserId}\nversion: ${ctx.stationInfo.version ?? '-'}\n</bot>`,
    )
  }
  if (!parts.length) return input.userText
  return `<context>\n${parts.join('\n\n')}\n</context>\n\n<message>\n${input.userText}\n</message>`
}

export interface PlanTaskInput {
  userText: string
  project: { name: string; description?: string; tags?: string[] }
  title: string
}

export interface DeepChatReplyInput {
  userText: string
  /** path 作为 claude -p 的 cwd;name 用于提示词 · 必须是 findActive() 里的项目 */
  project: { name: string; path: string }
  botName?: string
}

export interface AnthropicClient {
  classify(input: ClassifyInput): Promise<EmailClassification>
  chatReply(input: ChatReplyInput): Promise<string>
  deepChatReply(input: DeepChatReplyInput): Promise<string>
  planTask(input: PlanTaskInput): Promise<string>
}

const SYSTEM_PROMPT = `You are a task classifier for a remote Claude Code workstation.

Given the email body below, produce a JSON object with exactly these fields:
- urgency: "urgent" | "normal"
- projectHint: matching project id from <known_projects> or null
- taskType: "new_task" | "rerun" | "question" | "deep_question" | "ambiguous"
- title: ≤40 Chinese chars or 60 English chars
- cleanedPrompt: direct instruction to coding agent, strip greetings/tokens
- reasoning: 1-2 sentence justification

urgency=urgent if body contains 紧急/urgent/asap/马上/立刻/优先 OR describes a production bug.
taskType rules:
  - "rerun" if body references a recent task or starts with Re:
  - "question" if asking status only (做完了吗? / 在线吗? / 最近任务啥情况) — 可直接查 DB 回答
  - "deep_question" if asking about project content / design / plans / docs / architecture
    (e.g. 看看 X 项目有哪些规划 / 架构怎么设计 / PRD 写了啥 / 读一下 README 说说看) —
    needs to read project files (CLAUDE.md / docs/* / .claude/memory/ etc.)
  - "new_task" for new work
  - "ambiguous" if none fits

Respond with ONLY valid JSON, no markdown fences.`

const CHAT_SYSTEM_PROMPT = `你是 Claude Code Station 的微信机器人助手。用户通过微信跟你聊天,你给出**简洁、友好**的回复:

- 优先用中文;用户用英文则跟着用英文
- 一般情况下单条回复控制在 3 句话以内,不要啰嗦
- 不要假设自己能执行编码任务 —— 那是另一条路径;这里只负责对话
- 不要加 markdown 标题/代码块,保持纯文本便于微信阅读
- 可以少量 emoji,但别刷屏
- 若用户问到项目 / 任务 / 登录状态,**只基于 <context> 里的数据**如实回答,别编造
- 若 <context> 为空或不含相关信息,坦白"我现在没这个数据",并建议用户去 Station 界面查

## 分段输出规则
- 如果回答包含多个独立要点 / 分步说明 / 长列表,可以在段落之间**单独成行**插入 \`---\` 作为分段符
- 每个 \`---\` 分隔的段落会作为**独立的微信消息**发出,用户体验更好
- 单条消息超过 3000 字会被自动硬切,优先用 \`---\` 主动分段更自然
- 简短回答(1-3 句)不需要 \`---\`,直接返回即可`

const PLAN_SYSTEM_PROMPT = `你是 Claude Code Station 的任务规划助手。用户通过微信发来一个编码任务,你需要生成一份**简短的执行计划**,后续会有编码 agent 按计划执行。

要求:
- 只输出 3-5 条带数字编号的步骤,每条不超过 30 字
- 用动词开头(如"扫描"、"修改"、"测试")
- 只给步骤,**不要**结束语、不要问句、不要 markdown 标题
- 保持纯文本,不用代码块`

export function createRealAnthropicClient(apiKey: string): AnthropicClient {
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 未配置')
  const client = new Anthropic({ apiKey })

  async function haiku(system: string, user: string, maxTokens = 512): Promise<string> {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
    })
    return response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
      .trim()
  }

  return {
    async classify(input): Promise<EmailClassification> {
      const userMsg = buildUserMessage(input)
      try {
        const text = (await haiku(SYSTEM_PROMPT, userMsg))
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, '')
        const parsed = JSON.parse(text) as EmailClassification
        validateClassification(parsed)
        return parsed
      } catch (err) {
        logger.warn({ err }, 'Anthropic classification failed · fallback to ambiguous')
        return {
          urgency: 'normal',
          projectHint: null,
          taskType: 'ambiguous',
          title: input.subject.slice(0, 40) || '(无标题)',
          cleanedPrompt: input.body.trim(),
          reasoning: `LLM 调用失败:${err instanceof Error ? err.message : String(err)}`,
        }
      }
    },

    async chatReply(input): Promise<string> {
      const sys = input.botName
        ? CHAT_SYSTEM_PROMPT.replace('Claude Code Station', input.botName)
        : CHAT_SYSTEM_PROMPT
      return haiku(sys, buildChatUserMessage(input), 400)
    },

    async deepChatReply(): Promise<string> {
      // HTTP API 没有 file system / tool use · 必须落到 CLI 后端
      throw new Error(
        'deepChatReply requires CLI backend; set STATION_LLM_VIA_CLAUDE_CLI=1 or unset ANTHROPIC_API_KEY',
      )
    },

    async planTask(input): Promise<string> {
      const ctx = [
        `项目: ${input.project.name}`,
        input.project.description ? `简介: ${input.project.description}` : '',
        input.project.tags?.length ? `标签: ${input.project.tags.join(', ')}` : '',
        `任务标题: ${input.title}`,
        '',
        `用户原话:`,
        input.userText,
      ]
        .filter(Boolean)
        .join('\n')
      return haiku(PLAN_SYSTEM_PROMPT, ctx, 400)
    },
  }
}

function buildUserMessage(input: ClassifyInput): string {
  const projectsList = input.knownProjects
    .map(
      (p) =>
        `- ${p.id} · ${p.name}${p.description ? ' · ' + p.description : ''}${p.tags?.length ? ' [' + p.tags.join(',') + ']' : ''}`,
    )
    .join('\n')
  const recentTasks = input.recentTasks?.length
    ? '\n\n<recent_tasks>\n' +
      input.recentTasks.map((t) => `- ${t.id} · ${t.title} · ${t.status}`).join('\n') +
      '\n</recent_tasks>'
    : ''
  return `<known_projects>
${projectsList || '(none)'}
</known_projects>${recentTasks}

<email>
Subject: ${input.subject}

${input.body}
</email>`
}

function validateClassification(c: EmailClassification): void {
  if (!['urgent', 'normal'].includes(c.urgency)) throw new Error('invalid urgency')
  if (!['new_task', 'rerun', 'question', 'deep_question', 'ambiguous'].includes(c.taskType))
    throw new Error('invalid taskType')
  if (typeof c.title !== 'string') throw new Error('invalid title')
  if (typeof c.cleanedPrompt !== 'string') throw new Error('invalid cleanedPrompt')
}
