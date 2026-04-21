import { config } from '../config'
import { logger } from './logger'
import type { StationMailAccount } from '@cc-station/shared-types'
import { createRealSmtpClient, type SmtpClient } from './smtpClient'
import { createMockSmtpClient } from './smtpClient.mock'
import { createRealImapClient, type ImapClient } from './imapClient'
import { createMockImapClient } from './imapClient.mock'
import { createRealAnthropicClient, type AnthropicClient } from './anthropicClient'
import { createMockAnthropicClient } from './anthropicClient.mock'
import { createRealClaudeSpawner, type ClaudeSpawner } from './spawnClaude'
import { createMockClaudeSpawner } from './spawnClaude.mock'

export interface Infra {
  smtp: SmtpClient
  imap: ImapClient
  anthropic: AnthropicClient
  claude: ClaudeSpawner
  isMocked: { smtp: boolean; imap: boolean; anthropic: boolean; claude: boolean }
}

function envBool(name: string): boolean {
  const v = process.env[name]
  if (!v) return false
  return v === '1' || v.toLowerCase() === 'true'
}

export function createInfra(params: {
  station?: StationMailAccount
}): Infra {
  const { station } = params
  // 运行时(而非模块加载时)读取 env —— 测试可以在 beforeEach 里动态改
  const mockAll = envBool('STATION_MOCK') || config.mock.all
  const isMocked = {
    smtp: mockAll || envBool('STATION_MOCK_SMTP') || config.mock.smtp || !station,
    imap: mockAll || envBool('STATION_MOCK_IMAP') || config.mock.imap || !station,
    anthropic: mockAll || envBool('STATION_MOCK_LLM') || config.mock.llm || !config.anthropicApiKey,
    claude: mockAll || envBool('STATION_MOCK_CLAUDE') || config.mock.claude || !config.claudeBin,
  }

  const smtp: SmtpClient = isMocked.smtp
    ? createMockSmtpClient()
    : createRealSmtpClient(station!, config.mail.smtpPassword)

  const imap: ImapClient = isMocked.imap
    ? createMockImapClient()
    : createRealImapClient(station!, config.mail.imapPassword)

  const anthropic: AnthropicClient = isMocked.anthropic
    ? createMockAnthropicClient()
    : createRealAnthropicClient(config.anthropicApiKey)

  const claude: ClaudeSpawner = isMocked.claude
    ? createMockClaudeSpawner()
    : createRealClaudeSpawner(config.claudeBin)

  logger.info({ isMocked }, 'infra · mock flags')
  return { smtp, imap, anthropic, claude, isMocked }
}

export * from './smtpClient'
export * from './imapClient'
export * from './anthropicClient'
export * from './spawnClaude'
export * from './eventBus'
export * from './logger'
