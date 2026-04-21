/**
 * 根据稳定字符串(如 projectId)生成色相角度,产出 HSL 颜色字符串。
 * 同一输入永远返回同一颜色 —— 用于项目色块、头像背景等。
 */
export function hashHue(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash) % 360
}

export function projectColor(id: string, saturation = 68, lightness = 58): string {
  return `hsl(${hashHue(id)}, ${saturation}%, ${lightness}%)`
}

export function projectColorSoft(id: string): string {
  return `hsl(${hashHue(id)}, 58%, 48%)`
}

const PRESET_COLORS = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#8b5cf6', // violet
  '#06b6d4', // cyan
  '#f97316', // orange
  '#84cc16', // lime
]

export function presetProjectColor(id: string): string {
  return PRESET_COLORS[hashHue(id) % PRESET_COLORS.length]!
}
