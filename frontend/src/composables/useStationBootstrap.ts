import { subscribeWs } from '@/composables/useWebSocket'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useEmailsStore } from '@/stores/emails'
import { useWechatStore } from '@/stores/wechat'
import { useAuditStore } from '@/stores/audit'
import { useSettingsStore } from '@/stores/settings'
import { ApiError } from '@/api/client'

let bootstrapped = false
let inflight: Promise<void> | null = null

/**
 * 登录完成后(或带 session 刷新后)加载所有 store 并订阅 WebSocket。
 * 幂等:多次调用只真正跑一次,第二次起直接拿到同一个 resolved Promise。
 */
export function bootstrapStation(): Promise<void> {
  if (bootstrapped) return Promise.resolve()
  if (inflight) return inflight

  inflight = (async () => {
    const tasks = useTasksStore()
    const projects = useProjectsStore()
    const emails = useEmailsStore()
    const wechat = useWechatStore()
    const audit = useAuditStore()
    const settings = useSettingsStore()

    try {
      await Promise.all([
        projects.load(),
        tasks.load(),
        emails.load(),
        wechat.load().catch(() => {}),
        wechat.loadStatus().catch(() => {}),
        settings.load(),
        audit.load().catch(() => {}),
      ])
      subscribeWs(() => {})
      bootstrapped = true
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // 被重定向到 login,保持 bootstrapped=false 让下次登录后重试
        return
      }
      console.warn('station bootstrap failed', err)
    } finally {
      inflight = null
    }
  })()

  return inflight
}

/** 登出时重置,让下次登录重新加载 */
export function resetStationBootstrap() {
  bootstrapped = false
  inflight = null
}
