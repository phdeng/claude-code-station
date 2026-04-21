<script setup lang="ts">
import { computed } from 'vue'
import { Loader2 } from 'lucide-vue-next'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    disabled?: boolean
    loading?: boolean
    fullWidth?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  {
    variant: 'primary',
    size: 'md',
    disabled: false,
    loading: false,
    fullWidth: false,
    type: 'button',
  },
)

defineEmits<{ click: [MouseEvent] }>()

const classes = computed(() => {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed select-none'
  const sizes: Record<Size, string> = {
    sm: 'h-7 px-2.5 text-xs',
    md: 'h-9 px-3.5 text-sm',
    lg: 'h-11 px-5 text-[15px]',
  }
  const variants: Record<Variant, string> = {
    primary:
      'bg-accent text-white hover:bg-accent/90 active:bg-accent/80 shadow-sm hover:shadow focus-visible:ring-2 focus-visible:ring-accent/40',
    secondary:
      'bg-surface-2 text-text hover:bg-surface-2/70 active:bg-surface-2 border border-border/60 focus-visible:ring-2 focus-visible:ring-accent/40',
    ghost:
      'bg-transparent text-text hover:bg-surface-2/60 active:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent/40',
    danger:
      'bg-danger text-white hover:bg-danger/90 active:bg-danger/80 shadow-sm focus-visible:ring-2 focus-visible:ring-danger/40',
  }
  return [base, sizes[props.size], variants[props.variant], props.fullWidth ? 'w-full' : '']
})
</script>

<template>
  <button
    :type="type"
    :class="classes"
    :disabled="disabled || loading"
    @click="(e) => $emit('click', e)"
  >
    <Loader2 v-if="loading" class="w-3.5 h-3.5 animate-spin" />
    <slot v-else name="prefix" />
    <slot />
    <slot name="suffix" />
  </button>
</template>
