import bcrypt from 'bcrypt'
import type { AuthRepo } from '../repositories/auth'
import type { AuditRepo } from '../repositories/audit'
import { logger } from '../infra/logger'

const FAILED_ATTEMPTS = new Map<string, { count: number; lockedUntil?: number }>()

export interface AuthResult {
  ok: boolean
  token?: string
  expiresAt?: number
  error?: 'invalid_password' | 'locked' | 'config_missing'
  retryAfterSec?: number
}

export class AuthService {
  constructor(
    private auth: AuthRepo,
    private audit: AuditRepo,
    private getPasswordHash: () => string,
    private getSessionLifetimeHours: () => number,
    private getMaxAttempts: () => number,
  ) {}

  async login(password: string, ip: string): Promise<AuthResult> {
    const rec = FAILED_ATTEMPTS.get(ip) ?? { count: 0 }
    if (rec.lockedUntil && rec.lockedUntil > Date.now()) {
      return { ok: false, error: 'locked', retryAfterSec: Math.ceil((rec.lockedUntil - Date.now()) / 1000) }
    }

    const hash = this.getPasswordHash()
    if (!hash) {
      logger.warn('STATION_ADMIN_PASSWORD_HASH 未设置,尝试匹配默认密码 "cc-station"')
      if (password !== 'cc-station') {
        return { ok: false, error: 'config_missing' }
      }
    } else {
      const valid = await bcrypt.compare(password, hash)
      if (!valid) {
        rec.count += 1
        if (rec.count >= this.getMaxAttempts()) {
          rec.lockedUntil = Date.now() + 10 * 60 * 1000
          this.audit.log('auth.login_failed', { ip, reason: 'locked_after_attempts', count: rec.count })
        } else {
          this.audit.log('auth.login_failed', { ip, reason: 'invalid_password', count: rec.count })
        }
        FAILED_ATTEMPTS.set(ip, rec)
        return { ok: false, error: 'invalid_password' }
      }
    }

    // 成功
    FAILED_ATTEMPTS.delete(ip)
    const session = this.auth.create(this.getSessionLifetimeHours())
    this.audit.log('auth.login_success', { ip })
    return { ok: true, token: session.token, expiresAt: session.expiresAt }
  }

  logout(token: string) {
    this.auth.revoke(token)
    this.audit.log('auth.logout', {})
  }

  verify(token: string): boolean {
    const session = this.auth.findValid(token)
    if (!session) return false
    this.auth.touch(token)
    return true
  }

  /** 工具:把明文密码转为 bcrypt hash(用于首次启动向导 / CLI --hash) */
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 10)
  }
}
