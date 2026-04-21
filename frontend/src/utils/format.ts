import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/zh-cn'

dayjs.extend(relativeTime)
dayjs.locale('zh-cn')

export function formatRelative(ts?: number): string {
  if (!ts) return '—'
  return dayjs(ts).fromNow()
}

export function formatDate(ts?: number, pattern = 'YYYY-MM-DD HH:mm'): string {
  if (!ts) return '—'
  return dayjs(ts).format(pattern)
}

export function truncate(str: string, max = 80): string {
  if (str.length <= max) return str
  return str.slice(0, max - 1) + '…'
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  const sec = Math.floor(ms / 1000)
  if (sec < 60) return `${sec}s`
  const min = Math.floor(sec / 60)
  const remSec = sec % 60
  return remSec ? `${min}m ${remSec}s` : `${min}m`
}
