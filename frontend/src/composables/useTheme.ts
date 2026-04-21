import { watch } from 'vue'
import { useStorage } from '@vueuse/core'
import type { Theme } from '@/types'

const storedTheme = useStorage<Theme>('cc-station:v1:theme', 'dark')

function apply(theme: Theme) {
  const root = document.documentElement
  if (theme === 'dark') {
    root.classList.add('dark')
    root.classList.remove('light')
  } else {
    root.classList.add('light')
    root.classList.remove('dark')
  }
}

// 监听 storage 变化(FOUC 脚本已经在 HTML 首次渲染前设了 class,这里保持同步)
watch(storedTheme, (v) => apply(v), { immediate: true })

export function useTheme() {
  function toggle() {
    storedTheme.value = storedTheme.value === 'dark' ? 'light' : 'dark'
  }
  function setTheme(t: Theme) {
    storedTheme.value = t
  }
  return { theme: storedTheme, toggle, setTheme }
}
