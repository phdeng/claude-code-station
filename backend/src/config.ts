import { config as loadEnv } from 'dotenv'
import { resolve } from 'node:path'
import { homedir } from 'node:os'

// 加载顺序(dotenv 默认不会覆盖已设变量 → 先加载的优先级最高):
//   1. <repo>/.env.local  —— 本机敏感凭据(SMTP 密码等),.gitignore 忽略
//   2. <repo>/.env        —— 项目默认配置,敏感字段留空占位
//   3. backend/.env       —— 后端包级兜底(很少用)
loadEnv({ path: resolve(process.cwd(), '../.env.local') })
loadEnv({ path: resolve(process.cwd(), '../.env') })
loadEnv()

function bool(v: string | undefined, fallback = false): boolean {
  if (v === undefined) return fallback
  return v === '1' || v.toLowerCase() === 'true'
}

function num(v: string | undefined, fallback: number): number {
  if (v === undefined) return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

const mockAll = bool(process.env.STATION_MOCK, false)

export const config = {
  version: '0.3.1' as const,

  port: num(process.env.STATION_PORT, 5175),
  bindHost: (process.env.STATION_BIND ?? '127.0.0.1') as '127.0.0.1' | '0.0.0.0',

  logLevel: process.env.LOG_LEVEL ?? 'info',

  dataDir: process.env.STATION_DATA_DIR ?? `${homedir()}/.claude/station`,
  claudeBin: process.env.CLAUDE_BIN ?? '',

  auth: {
    adminPasswordHash: process.env.STATION_ADMIN_PASSWORD_HASH ?? '',
    hookToken: process.env.STATION_HOOK_TOKEN ?? '',
  },

  mail: {
    smtpPassword: process.env.STATION_SMTP_PASSWORD ?? '',
    imapPassword: process.env.STATION_IMAP_PASSWORD ?? '',
  },

  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',

  mock: {
    all: mockAll,
    smtp: mockAll || bool(process.env.STATION_MOCK_SMTP),
    imap: mockAll || bool(process.env.STATION_MOCK_IMAP),
    llm: mockAll || bool(process.env.STATION_MOCK_LLM),
    claude: mockAll || bool(process.env.STATION_MOCK_CLAUDE),
    wechat: mockAll || bool(process.env.STATION_MOCK_WECHAT),
  },
} as const

export type StationConfig = typeof config
