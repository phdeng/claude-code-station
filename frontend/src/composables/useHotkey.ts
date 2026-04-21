import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 两键序列快捷键(Linear 风)。
 * 例如:g t → 跳 tasks;g d → 跳 dashboard。
 * 超过 1 秒未按第二键自动重置。
 *
 * 也支持单键,前提是不在输入框里按下。
 */
export interface HotkeyHandler {
  (): void
}

export type HotkeyMap = Record<string, HotkeyHandler>

export function useHotkey(map: HotkeyMap, options: { sequenceTimeout?: number } = {}) {
  const timeout = options.sequenceTimeout ?? 1000
  const buffer = ref('')
  let timer: number | null = null

  function reset() {
    buffer.value = ''
    if (timer) {
      window.clearTimeout(timer)
      timer = null
    }
  }

  function isEditable(t: EventTarget | null) {
    if (!(t instanceof HTMLElement)) return false
    const tag = t.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || t.isContentEditable
  }

  function handler(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (isEditable(e.target)) return

    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const nextBuffer = buffer.value + key

    // 完整匹配多键序列
    if (map[nextBuffer]) {
      e.preventDefault()
      map[nextBuffer]!()
      reset()
      return
    }

    // 尝试单键匹配
    if (map[key] && !buffer.value) {
      e.preventDefault()
      map[key]!()
      return
    }

    // 可能是序列前缀 —— 只有 map 里有某个键以 nextBuffer 开头才保留
    const hasPrefix = Object.keys(map).some((k) => k.startsWith(nextBuffer) && k !== nextBuffer)
    if (hasPrefix) {
      buffer.value = nextBuffer
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(reset, timeout)
    } else {
      reset()
    }
  }

  onMounted(() => window.addEventListener('keydown', handler))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handler)
    reset()
  })

  return { buffer }
}
