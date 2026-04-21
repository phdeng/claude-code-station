<script setup lang="ts">
import { computed } from 'vue'

type Variant = 'default' | 'accent' | 'success' | 'warning' | 'danger' | 'urgent'
type Size = 'sm' | 'md'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    dot?: boolean
  }>(),
  {
    variant: 'default',
    size: 'sm',
    dot: false,
  },
)

const classes = computed(() => {
  const base = 'inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap'
  const sizes: Record<Size, string> = {
    sm: 'h-5 px-2 text-[10.5px]',
    md: 'h-6 px-2.5 text-xs',
  }
  const variants: Record<Variant, string> = {
    default: 'bg-surface-2 text-text-dim',
    accent: 'bg-accent/10 text-accent',
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    danger: 'bg-danger/10 text-danger',
    urgent: 'bg-danger/10 text-danger',
  }
  return [base, sizes[props.size], variants[props.variant]]
})

const dotClass = computed(() => {
  const map: Record<Variant, string> = {
    default: 'bg-text-dim',
    accent: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    urgent: 'bg-danger animate-pulse-dot',
  }
  return map[props.variant]
})
</script>

<template>
  <span :class="classes">
    <span v-if="dot || variant === 'urgent'" class="w-1.5 h-1.5 rounded-full" :class="dotClass" />
    <slot />
  </span>
</template>
