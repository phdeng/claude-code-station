<script setup lang="ts" generic="T extends string | number">
interface Segment {
  value: T
  label: string
  count?: number
}

const props = defineProps<{
  modelValue: T
  options: Segment[]
}>()

defineEmits<{ 'update:modelValue': [T] }>()

function isActive(v: T) {
  return v === props.modelValue
}
</script>

<template>
  <div
    role="tablist"
    class="inline-flex items-center p-1 bg-surface-2/50 border border-border/50 rounded-lg gap-0.5"
  >
    <button
      v-for="opt in options"
      :key="String(opt.value)"
      type="button"
      role="tab"
      :aria-selected="isActive(opt.value)"
      class="inline-flex items-center gap-1.5 px-3 h-7 rounded-md text-xs font-medium transition-all duration-150 focus-visible:ring-2 focus-visible:ring-accent/40"
      :class="
        isActive(opt.value)
          ? 'bg-surface text-text shadow-sm'
          : 'text-text-dim hover:text-text hover:bg-surface-2/60'
      "
      @click="$emit('update:modelValue', opt.value)"
    >
      <span>{{ opt.label }}</span>
      <span
        v-if="typeof opt.count === 'number'"
        class="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] tabular-nums"
        :class="isActive(opt.value) ? 'bg-accent/15 text-accent' : 'bg-surface-2 text-text-dim'"
      >
        {{ opt.count }}
      </span>
    </button>
  </div>
</template>
