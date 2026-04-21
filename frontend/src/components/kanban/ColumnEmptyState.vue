<script setup lang="ts">
import { computed } from 'vue'
import { Inbox, PlayCircle, CheckCircle2, AlertTriangle } from 'lucide-vue-next'
import type { TaskStatus } from '@/types'

const props = defineProps<{ status: TaskStatus }>()

const config = computed(() => {
  const map: Record<string, { icon: typeof Inbox; title: string; hint: string; hue: string }> = {
    pending: {
      icon: Inbox,
      title: '一切就绪',
      hint: '创建任务或等待邮件',
      hue: 'from-accent/25 to-accent/5',
    },
    running: {
      icon: PlayCircle,
      title: '没有执行中',
      hint: 'Worker 正在等下一个任务',
      hue: 'from-warning/25 to-warning/5',
    },
    done: {
      icon: CheckCircle2,
      title: '还没完成项',
      hint: '完成的任务会归档到这里',
      hue: 'from-success/25 to-success/5',
    },
    failed: {
      icon: AlertTriangle,
      title: '没有失败任务',
      hint: '一切顺利 ✨',
      hue: 'from-danger/20 to-danger/5',
    },
  }
  return map[props.status] ?? map.pending!
})
</script>

<template>
  <div class="flex flex-col items-center justify-center py-10 px-4 text-center gap-3">
    <div class="relative flex items-center justify-center w-16 h-16">
      <div
        class="absolute inset-0 rounded-full bg-gradient-to-br blur-xl"
        :class="config.hue"
      />
      <div
        class="relative flex items-center justify-center w-12 h-12 rounded-2xl bg-surface/80 border border-border/50"
      >
        <component :is="config.icon" class="w-5 h-5 text-text-dim" :stroke-width="1.5" />
      </div>
    </div>
    <div class="space-y-0.5">
      <p class="text-[13px] font-semibold text-text/80 tracking-tight">{{ config.title }}</p>
      <p class="text-[11px] text-text-dim leading-relaxed">{{ config.hint }}</p>
    </div>
  </div>
</template>
