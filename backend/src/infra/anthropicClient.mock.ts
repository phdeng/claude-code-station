import type { EmailClassification } from '@cc-station/shared-types'
import type { AnthropicClient, ClassifyInput } from './anthropicClient'

const URGENT_WORDS = ['紧急', 'urgent', 'asap', '马上', '立刻', '优先', '立即']
const QUESTION_WORDS = ['做完了吗', '状态', 'status', '怎么样了', '吗?', 'how is', 'is it done']
const DEEP_QUESTION_WORDS = [
  '规划', '架构', '文档', '设计', '实现', '逻辑', '计划',
  'readme', 'prd', 'roadmap', 'memory', 'claude.md',
]

function detectProject(input: ClassifyInput): string | null {
  const hay = `${input.subject} ${input.body}`.toLowerCase()
  for (const p of input.knownProjects) {
    if (hay.includes(p.name.toLowerCase())) return p.id
    if (p.description && hay.includes(p.description.toLowerCase())) return p.id
    for (const t of p.tags ?? []) {
      if (hay.includes(t.toLowerCase())) return p.id
    }
  }
  return null
}

/** Mock 分类器:用关键字规则给出稳定可预测的输出 */
export function createMockAnthropicClient(): AnthropicClient {
  return {
    async classify(input): Promise<EmailClassification> {
      const hay = `${input.subject}\n${input.body}`.toLowerCase()
      const urgency: EmailClassification['urgency'] =
        URGENT_WORDS.some((w) => hay.includes(w)) ? 'urgent' : 'normal'

      let taskType: EmailClassification['taskType'] = 'new_task'
      if (/^re:/i.test(input.subject) || /\[task #\w+/i.test(input.subject)) {
        taskType = 'rerun'
      } else if (DEEP_QUESTION_WORDS.some((w) => hay.includes(w))) {
        taskType = 'deep_question'
      } else if (QUESTION_WORDS.some((w) => hay.includes(w))) {
        taskType = 'question'
      }

      const projectHint = detectProject(input)
      if (!projectHint && input.knownProjects.length === 0) {
        taskType = 'ambiguous'
      }

      const title =
        input.subject
          .replace(/^(re:|fwd?:|回复:|转发:)\s*/i, '')
          .slice(0, 40) || '(无标题)'

      return {
        urgency,
        projectHint,
        taskType,
        title,
        cleanedPrompt: input.body.trim(),
        reasoning: `[mock] urgency=${urgency} via 关键字;taskType=${taskType};project=${projectHint ?? 'null'}`,
      }
    },

    async chatReply({ userText }): Promise<string> {
      return `[mock 回复] 收到你说: ${userText.slice(0, 60)}`
    },

    async deepChatReply({ userText, project }): Promise<string> {
      return `[mock-deep] 假装读了 ${project.name} 的 CLAUDE.md/docs,针对"${userText.slice(0, 30)}"返回摘要。(真环境需 claude CLI 后端)`
    },

    async planTask({ title }): Promise<string> {
      return `1. 理解"${title}"的需求\n2. 实施必要改动\n3. 运行测试\n4. 总结并汇报`
    },
  }
}
