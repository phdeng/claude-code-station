import Anthropic from '@anthropic-ai/sdk'
import type { EmailClassification } from '@cc-station/shared-types'
import { logger } from './logger'

export interface ClassifyInput {
  subject: string
  body: string
  knownProjects: Array<{ id: string; name: string; description?: string; tags?: string[] }>
  recentTasks?: Array<{ id: string; title: string; projectId: string; status: string }>
}

export interface AnthropicClient {
  classify(input: ClassifyInput): Promise<EmailClassification>
}

const SYSTEM_PROMPT = `You are a task classifier for a remote Claude Code workstation.

Given the email body below, produce a JSON object with exactly these fields:
- urgency: "urgent" | "normal"
- projectHint: matching project id from <known_projects> or null
- taskType: "new_task" | "rerun" | "question" | "ambiguous"
- title: ≤40 Chinese chars or 60 English chars
- cleanedPrompt: direct instruction to coding agent, strip greetings/tokens
- reasoning: 1-2 sentence justification

urgency=urgent if body contains 紧急/urgent/asap/马上/立刻/优先 OR describes a production bug.
taskType rules:
  - "rerun" if body references a recent task or starts with Re:
  - "question" if asking for status (做完了吗?)
  - "new_task" for new work
  - "ambiguous" if none fits

Respond with ONLY valid JSON, no markdown fences.`

export function createRealAnthropicClient(apiKey: string): AnthropicClient {
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY 未配置')
  const client = new Anthropic({ apiKey })

  return {
    async classify(input): Promise<EmailClassification> {
      const userMsg = buildUserMessage(input)
      try {
        const response = await client.messages.create({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 512,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userMsg }],
        })
        const text = response.content
          .map((block) => (block.type === 'text' ? block.text : ''))
          .join('')
          .trim()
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
  if (!['new_task', 'rerun', 'question', 'ambiguous'].includes(c.taskType))
    throw new Error('invalid taskType')
  if (typeof c.title !== 'string') throw new Error('invalid title')
  if (typeof c.cleanedPrompt !== 'string') throw new Error('invalid cleanedPrompt')
}
