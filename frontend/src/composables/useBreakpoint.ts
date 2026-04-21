import { useMediaQuery } from '@vueuse/core'

export function useBreakpoint() {
  const isLg = useMediaQuery('(min-width: 1024px)')
  const isMd = useMediaQuery('(min-width: 768px)')
  const isSm = useMediaQuery('(min-width: 640px)')
  const isTouch = useMediaQuery('(hover: none) and (pointer: coarse)')
  return { isLg, isMd, isSm, isTouch }
}
