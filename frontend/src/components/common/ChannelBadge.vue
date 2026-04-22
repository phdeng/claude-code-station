<script setup lang="ts">
import { computed } from 'vue'
import { Mail, MessageCircle } from 'lucide-vue-next'
import type { TaskSource } from '@cc-station/shared-types'

const props = withDefaults(
  defineProps<{
    source?: TaskSource
    /** 显示紧凑版(只有图标) */
    compact?: boolean
  }>(),
  { compact: false },
)

const meta = computed(() => {
  switch (props.source) {
    case 'wechat':
      return { icon: MessageCircle, label: '微信', class: 'bg-success/10 text-success' }
    case 'email':
      return { icon: Mail, label: '邮件', class: 'bg-accent/10 text-accent' }
    default:
      return { icon: Mail, label: '手动', class: 'bg-surface-2 text-text-dim' }
  }
})
</script>

<template>
  <span
    class="inline-flex items-center gap-1 rounded-full h-5 text-[10.5px] font-medium whitespace-nowrap"
    :class="[meta.class, compact ? 'w-5 justify-center px-0' : 'px-2']"
    :title="meta.label"
  >
    <component :is="meta.icon" class="w-3 h-3" :stroke-width="2.25" />
    <span v-if="!compact">{{ meta.label }}</span>
  </span>
</template>
