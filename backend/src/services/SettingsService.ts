import { cpus } from 'node:os'
import type { Settings } from '@cc-station/shared-types'
import type { SettingsRepo } from '../repositories/settings'
import { eventBus } from '../infra/eventBus'

const CPU_COUNT: number = (() => {
  try {
    return cpus().length
  } catch {
    return 3
  }
})()

export const DEFAULT_SETTINGS: Settings = {
  email: {
    station: {
      displayName: 'Claude Code Station',
      address: 'station@example.com',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      smtpPassword: '',
      imapHost: 'imap.gmail.com',
      imapPort: 993,
      imapPassword: '',
      pollIntervalSeconds: 30,
    },
    user: {
      displayName: '我',
      address: 'you@example.com',
    },
    replyToken: randomToken(),
  },
  security: {
    dangerousKeywords: ['rm -rf', 'format', 'DROP TABLE', 'mkfs', ':(){ :|:& };:'],
    maxLoginAttempts: 5,
    sessionLifetimeHours: 24,
    bindHost: '127.0.0.1',
  },
  behavior: {
    maxConcurrentJobs: Math.max(1, Math.min(3, CPU_COUNT - 1)),
    taskTimeoutMinutes: 30,
    debounceSeconds: 180,
    digestWindowMinutes: 5,
    projectScanIntervalSeconds: 300,
  },
  system: {
    version: '0.3.1',
    dataDir: '~/.claude/station',
    autoStart: true,
  },
  wechat: {
    enabled: false,
    station: {
      botNickname: 'Claude Code Station',
      storageDir: '~/.wechatbot',
      logLevel: 'info',
    },
    user: {
      displayName: '我',
      wxUserId: '',
    },
    allowedWxIds: [],
    loginStatus: 'logged_out',
  },
}

function randomToken(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let t = ''
  for (let i = 0; i < 16; i++) t += chars[Math.floor(Math.random() * chars.length)]
  return `cc-station-${t}`
}

export class SettingsService {
  private cache: Settings | null = null

  constructor(private repo: SettingsRepo) {}

  load(): Settings {
    if (this.cache) return this.cache
    const stored = this.repo.get()
    if (!stored) {
      const initial = structuredClone(DEFAULT_SETTINGS)
      this.repo.set(initial)
      this.cache = initial
    } else {
      // 深合并默认值,让新增字段自动补齐
      this.cache = deepMerge(structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, unknown>, stored as unknown as Record<string, unknown>) as unknown as Settings
    }
    return this.cache
  }

  get(): Settings {
    return this.load()
  }

  /** 深 merge 并持久化;密码空串表示"不修改" */
  update(patch: DeepPartial<Settings>): Settings {
    const current = this.load()
    const next = deepMerge(
      structuredClone(current) as unknown as Record<string, unknown>,
      patch as unknown as Record<string, unknown>,
    ) as unknown as Settings

    // 密码字段:空串保留旧值
    if (next.email?.station && current.email.station) {
      if (next.email.station.smtpPassword === '') next.email.station.smtpPassword = current.email.station.smtpPassword
      if (next.email.station.imapPassword === '') next.email.station.imapPassword = current.email.station.imapPassword
    }

    this.cache = next
    this.repo.set(next)
    eventBus.emitTyped('settings:changed', { section: 'email' })
    return next
  }

  /** 返回可暴露给 API 的版本:密码字段掩码 */
  toPublic(settings: Settings = this.load()): Settings {
    const masked = structuredClone(settings)
    if (masked.email.station.smtpPassword) masked.email.station.smtpPassword = '***'
    if (masked.email.station.imapPassword) masked.email.station.imapPassword = '***'
    return masked
  }

  reset() {
    this.cache = null
  }
}

type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T

function deepMerge(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  for (const key of Object.keys(patch)) {
    const p = patch[key]
    const b = base[key]
    if (p === undefined) continue
    if (isPlainObject(p) && isPlainObject(b)) {
      base[key] = deepMerge({ ...b }, p)
    } else {
      base[key] = p
    }
  }
  return base
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
