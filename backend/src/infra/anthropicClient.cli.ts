import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import type { EmailClassification } from '@cc-station/shared-types'
import type {
  AnthropicClient,
  ClassifyInput,
  ChatReplyInput,
  DeepChatReplyInput,
  PlanTaskInput,
} from './anthropicClient'
import { buildChatUserMessage } from './anthropicClient'
import { logger } from './logger'

/**
 * 基于 `claude -p` 的 Anthropic 客户端 · 走 Claude Code CLI 登录态,不需要 ANTHROPIC_API_KEY
 *
 * 代价:每次要 spawn 一个进程,冷启动延迟 ~2-5s(vs API 直调 ~0.5s)
 * 收益:用户已经有 claude.ai Max 订阅 / 已登录 CLI 时,零额外配置即可用
 */

const DEFAULT_MODEL = 'haiku'
const CLASSIFY_TIMEOUT_MS = 30_000
const CHAT_TIMEOUT_MS = 25_000
const PLAN_TIMEOUT_MS = 25_000
const DEEP_TIMEOUT_MS = 60_000
/** 深聊天:只开 Read/Glob/Grep,让模型读非代码文档 */
const DEEP_ALLOWED_TOOLS = ['Read', 'Glob', 'Grep']
/** 显式禁 claude -p 默认可能带进来的副作用工具 */
const DEEP_DISALLOWED_TOOLS = [
  'Bash',
  'Edit',
  'Write',
  'Task',
  'WebFetch',
  'WebSearch',
  'NotebookEdit',
]

/** 禁用所有 tool · chat/plan/classify 都是纯文本生成,不允许 claude CLI 去读文件/跑命令 */
const DISALLOWED_TOOLS = [
  'Bash',
  'Edit',
  'Write',
  'Read',
  'Glob',
  'Grep',
  'Task',
  'WebFetch',
  'WebSearch',
  'NotebookEdit',
]

const CLASSIFY_SYSTEM = `You are a task classifier for a remote Claude Code workstation.

Given the message below, produce a JSON object with exactly these fields:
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

Respond with ONLY valid JSON, no markdown fences, no preamble.`

const CHAT_SYSTEM = `你是 Claude Code Station 的微信机器人助手。用户通过微信跟你聊天,你给出**简洁、友好**的回复:

- 优先用中文;用户用英文则跟着用英文
- 一般情况下单条回复控制在 3 句话以内,不要啰嗦
- 不要假设自己能执行编码任务 —— 那是另一条路径;这里只负责对话
- 不要加 markdown 标题/代码块,保持纯文本便于微信阅读
- 可以少量 emoji,但别刷屏
- 不要调用任何工具,**只基于 <context> 里的数据**回答项目 / 任务 / 登录状态类问题,别编造
- 若 <context> 为空或不含相关信息,坦白"我现在没这个数据",并建议用户去 Station 界面查

## 分段输出规则
- 如果回答包含多个独立要点 / 分步说明 / 长列表,可以在段落之间**单独成行**插入 \`---\` 作为分段符
- 每个 \`---\` 分隔的段落会作为**独立的微信消息**发出,用户体验更好
- 单条消息超过 3000 字会被自动硬切,优先用 \`---\` 主动分段更自然
- 简短回答(1-3 句)不需要 \`---\`,直接返回即可`

const PLAN_SYSTEM = `你是 Claude Code Station 的任务规划助手。用户通过微信发来一个编码任务,你需要生成一份**简短的执行计划**,后续会有编码 agent 按计划执行。

要求:
- 只输出 3-5 条带数字编号的步骤,每条不超过 30 字
- 用动词开头(如"扫描"、"修改"、"测试")
- 只给步骤,**不要**结束语、不要问句、不要 markdown 标题
- 保持纯文本,不用代码块
- 不要调用任何工具,凭已知信息规划`

const DEEP_SYSTEM = `你是 Claude Code Station 的微信机器人助手,现在正在**项目 {{PROJECT_NAME}} 的工作目录**里回答用户问题。

你**可以**使用 Read / Glob / Grep 工具读取以下类文件来找答案:
- CLAUDE.md(项目文档入口)
- docs/ 下的任何 md/txt 非代码文件
- .claude/memory/ 下的记忆文件
- README.md / ROADMAP.md / PRD*.md / CHANGELOG.md 之类
- 其它 md / txt / json / yml / toml 配置类文件

你**不能**:
- 修改任何文件(Edit/Write 已被禁)
- 执行命令(Bash 已被禁)
- 访问网络(WebFetch/WebSearch 已被禁)
- 读代码文件(.ts/.tsx/.js/.py/.go/.java 等代码)—— 只摘非代码文档

回复要求:
- 中文 / 简洁,不超过 500 字
- 先给结论再列依据,每条依据**注明来源文件名**
- 如果项目里真的没对应文档,坦白"我在项目里没找到相关文档"+ 建议去 Station UI 翻
- 长回复可用**单独一行 \`---\`** 分段,微信会自动切多条发`

interface RunOptions {
  systemPrompt: string
  userText: string
  model?: string
  timeoutMs?: number
  /** 工作目录 · 默认 tmpdir() · deep chat 走项目目录 */
  cwd?: string
  /** 允许的工具集合;不传则不加 --allowedTools(claude 默认按 permission-mode 判) */
  allowedTools?: string[]
  /** 禁止的工具集合;默认用 DISALLOWED_TOOLS */
  disallowedTools?: string[]
  /** Permission mode;不传则不加 flag(claude 默认 default) */
  permissionMode?: 'plan' | 'acceptEdits' | 'dontAsk' | 'bypassPermissions'
}

function runClaude(bin: string, opts: RunOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const disallow = opts.disallowedTools ?? DISALLOWED_TOOLS
    const args: string[] = [
      '-p',
      '--model',
      opts.model ?? DEFAULT_MODEL,
      '--output-format',
      'text',
      '--system-prompt',
      opts.systemPrompt,
    ]
    if (opts.allowedTools?.length) args.push('--allowedTools', ...opts.allowedTools)
    if (disallow.length) args.push('--disallowedTools', ...disallow)
    if (opts.permissionMode) args.push('--permission-mode', opts.permissionMode)

    const proc = spawn(bin, args, {
      cwd: opts.cwd ?? tmpdir(),
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1' },
    })
    const timeoutMs = opts.timeoutMs ?? 30_000
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGTERM')
      } catch {
        /* already dead */
      }
      reject(new Error(`claude -p timed out after ${timeoutMs}ms`))
    }, timeoutMs)
    proc.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
    proc.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
    proc.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    proc.on('exit', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        return reject(
          new Error(`claude -p exited ${code}: ${stderr.slice(0, 500) || '(empty stderr)'}`),
        )
      }
      resolve(stdout.trim())
    })
    proc.stdin.write(opts.userText)
    proc.stdin.end()
  })
}

function buildClassifyUserMessage(input: ClassifyInput): string {
  const projectsList = input.knownProjects
    .map(
      (p) =>
        `- ${p.id} · ${p.name}${p.description ? ' · ' + p.description : ''}${p.tags?.length ? ' [' + p.tags.join(',') + ']' : ''}`,
    )
    .join('\n')
  return `<known_projects>
${projectsList || '(none)'}
</known_projects>

<message>
Subject: ${input.subject}

${input.body}
</message>`
}

export function createClaudeCliAnthropicClient(claudeBin: string): AnthropicClient {
  logger.info({ claudeBin }, 'anthropic · using Claude Code CLI backend')

  return {
    async classify(input: ClassifyInput): Promise<EmailClassification> {
      const fallback = (reason: string): EmailClassification => ({
        urgency: 'normal',
        projectHint: null,
        taskType: 'ambiguous',
        title: input.subject.slice(0, 40) || '(无标题)',
        cleanedPrompt: input.body.trim(),
        reasoning: `claude CLI classify 失败:${reason}`,
      })
      try {
        const raw = await runClaude(claudeBin, {
          systemPrompt: CLASSIFY_SYSTEM,
          userText: buildClassifyUserMessage(input),
          timeoutMs: CLASSIFY_TIMEOUT_MS,
        })
        const json = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
        const parsed = JSON.parse(json) as EmailClassification
        if (!['urgent', 'normal'].includes(parsed.urgency)) throw new Error('invalid urgency')
        if (!['new_task', 'rerun', 'question', 'deep_question', 'ambiguous'].includes(parsed.taskType))
          throw new Error('invalid taskType')
        return parsed
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn({ err: msg }, 'anthropic-cli · classify failed, fallback to ambiguous')
        return fallback(msg)
      }
    },

    async chatReply(input: ChatReplyInput): Promise<string> {
      const sys = input.botName
        ? CHAT_SYSTEM.replace('Claude Code Station', input.botName)
        : CHAT_SYSTEM
      return runClaude(claudeBin, {
        systemPrompt: sys,
        userText: buildChatUserMessage(input),
        timeoutMs: CHAT_TIMEOUT_MS,
      })
    },

    async deepChatReply(input: DeepChatReplyInput): Promise<string> {
      let sys = DEEP_SYSTEM.replace('{{PROJECT_NAME}}', input.project.name)
      if (input.botName) sys = sys.replace('Claude Code Station', input.botName)
      logger.info(
        { project: input.project.name, cwd: input.project.path },
        'anthropic-cli · deep chat reply · 在项目 cwd 里跑只读 claude -p',
      )
      return runClaude(claudeBin, {
        systemPrompt: sys,
        userText: input.userText,
        cwd: input.project.path,
        allowedTools: DEEP_ALLOWED_TOOLS,
        disallowedTools: DEEP_DISALLOWED_TOOLS,
        permissionMode: 'plan',
        timeoutMs: DEEP_TIMEOUT_MS,
      })
    },

    async planTask(input: PlanTaskInput): Promise<string> {
      const ctx = [
        `项目: ${input.project.name}`,
        input.project.description ? `简介: ${input.project.description}` : '',
        input.project.tags?.length ? `标签: ${input.project.tags.join(', ')}` : '',
        `任务标题: ${input.title}`,
        '',
        '用户原话:',
        input.userText,
      ]
        .filter(Boolean)
        .join('\n')
      return runClaude(claudeBin, {
        systemPrompt: PLAN_SYSTEM,
        userText: ctx,
        timeoutMs: PLAN_TIMEOUT_MS,
      })
    },
  }
}
