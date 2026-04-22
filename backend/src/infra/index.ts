import { config } from '../config'
import { logger } from './logger'
import type { StationMailAccount, StationWxAccount, WechatSettings } from '@cc-station/shared-types'
import { createRealSmtpClient, type SmtpClient } from './smtpClient'
import { createMockSmtpClient } from './smtpClient.mock'
import { createRealImapClient, type ImapClient } from './imapClient'
import { createMockImapClient } from './imapClient.mock'
import { createRealAnthropicClient, type AnthropicClient } from './anthropicClient'
import { createMockAnthropicClient } from './anthropicClient.mock'
import { createClaudeCliAnthropicClient } from './anthropicClient.cli'
import { createRealClaudeSpawner, type ClaudeSpawner } from './spawnClaude'
import { createMockClaudeSpawner } from './spawnClaude.mock'
import { createRealWechatClient, type WechatClient } from './wechatClient'
import { createMockWechatClient } from './wechatClient.mock'

export type AnthropicBackend = 'mock' | 'api' | 'cli'

export interface Infra {
  smtp: SmtpClient
  imap: ImapClient
  anthropic: AnthropicClient
  anthropicBackend: AnthropicBackend
  claude: ClaudeSpawner
  wechat: WechatClient
  isMocked: { smtp: boolean; imap: boolean; anthropic: boolean; claude: boolean; wechat: boolean }
}

function envBool(name: string): boolean {
  const v = process.env[name]
  if (!v) return false
  return v === '1' || v.toLowerCase() === 'true'
}

export function createInfra(params: {
  station?: StationMailAccount
  wechat?: WechatSettings
}): Infra {
  const { station, wechat } = params
  // 运行时(而非模块加载时)读取 env —— 测试可以在 beforeEach 里动态改
  const mockAll = envBool('STATION_MOCK') || config.mock.all
  const wechatDisabled = !wechat?.enabled

  // Anthropic backend 选择 · 优先级:
  //   1. 显式 mock(STATION_MOCK / STATION_MOCK_LLM / config.mock.llm)→ mock
  //   2. 有 ANTHROPIC_API_KEY → api(最快,~500ms/次)
  //   3. 有 claude CLI → cli(用 claude.ai 登录态,~2-5s/次,但零额外配置)
  //   4. 都没有 → mock
  const forceMockLlm = mockAll || envBool('STATION_MOCK_LLM') || config.mock.llm
  const preferCli = envBool('STATION_LLM_VIA_CLAUDE_CLI')
  let anthropicBackend: AnthropicBackend
  if (forceMockLlm) anthropicBackend = 'mock'
  else if (preferCli && config.claudeBin) anthropicBackend = 'cli'
  else if (config.anthropicApiKey) anthropicBackend = 'api'
  else if (config.claudeBin) anthropicBackend = 'cli'
  else anthropicBackend = 'mock'

  const isMocked = {
    smtp: mockAll || envBool('STATION_MOCK_SMTP') || config.mock.smtp || !station,
    imap: mockAll || envBool('STATION_MOCK_IMAP') || config.mock.imap || !station,
    anthropic: anthropicBackend === 'mock',
    claude: mockAll || envBool('STATION_MOCK_CLAUDE') || config.mock.claude || !config.claudeBin,
    wechat: mockAll || envBool('STATION_MOCK_WECHAT') || config.mock.wechat || wechatDisabled,
  }

  const smtp: SmtpClient = isMocked.smtp
    ? createMockSmtpClient()
    : createRealSmtpClient(station!, config.mail.smtpPassword)

  const imap: ImapClient = isMocked.imap
    ? createMockImapClient()
    : createRealImapClient(station!, config.mail.imapPassword)

  const anthropic: AnthropicClient =
    anthropicBackend === 'api'
      ? createRealAnthropicClient(config.anthropicApiKey)
      : anthropicBackend === 'cli'
        ? createClaudeCliAnthropicClient(config.claudeBin)
        : createMockAnthropicClient()

  const claude: ClaudeSpawner = isMocked.claude
    ? createMockClaudeSpawner()
    : createRealClaudeSpawner(config.claudeBin)

  const wechatClient: WechatClient = isMocked.wechat
    ? createMockWechatClient()
    : createRealWechatClient(wechat!.station as StationWxAccount)

  logger.info({ isMocked, anthropicBackend }, 'infra · backend selection')
  return { smtp, imap, anthropic, anthropicBackend, claude, wechat: wechatClient, isMocked }
}

export * from './smtpClient'
export * from './imapClient'
export * from './anthropicClient'
export * from './spawnClaude'
export * from './wechatClient'
export * from './eventBus'
export * from './logger'
