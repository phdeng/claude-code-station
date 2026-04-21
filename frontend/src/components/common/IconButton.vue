<script setup lang="ts">
import { computed } from 'vue'

type Variant = 'default' | 'primary' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    disabled?: boolean
  }>(),
  {
    variant: 'default',
    size: 'md',
    disabled: false,
  },
)

defineEmits<{ click: [MouseEvent] }>()
defineOptions({ inheritAttrs: true })

const classes = computed(() => {
  const base =
    'inline-flex items-center justify-center rounded-lg transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-accent/40'
  const sizes: Record<Size, string> = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
  }
  const variants: Record<Variant, string> = {
    default: 'text-text-dim hover:text-text hover:bg-surface-2/60 active:bg-surface-2',
    primary: 'text-accent hover:bg-accent/10 active:bg-accent/15',
    danger: 'text-danger hover:bg-danger/10 active:bg-danger/15',
  }
  return [base, sizes[props.size], variants[props.variant]]
})
</script>

<template>
  <button
    type="button"
    :class="classes"
    :disabled="disabled"
    @click="(e) => $emit('click', e)"
  >
    <slot />
  </button>
</template>
