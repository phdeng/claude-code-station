<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowLeft, Filter, ScrollText } from 'lucide-vue-next'
import { useAuditStore } from '@/stores/audit'
import { formatDate, formatRelative } from '@/utils/format'
import Badge from '@/components/common/Badge.vue'
import EmptyState from '@/components/common/EmptyState.vue'

const audit = useAuditStore()
const filter = ref('')

const filtered = computed(() => {
  if (!filter.value) return audit.sorted
  return audit.sorted.filter((e) => e.event.includes(filter.value.toLowerCase()))
})

function variantOf(event: string): 'success' | 'warning' | 'danger' | 'accent' | 'default' {
  if (event.includes('success') || event.includes('done') || event.includes('enabled')) return 'success'
  if (event.includes('failed') || event.includes('rejected') || event.includes('missing')) return 'danger'
  if (event.includes('ignored') || event.includes('changed')) return 'warning'
  if (event.includes('discovered') || event.includes('spawned')) return 'accent'
  return 'default'
}
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-4xl mx-auto space-y-5">
    <RouterLink :to="{ name: 'settings' }" class="inline-flex items-center gap-1.5 text-xs text-text-dim hover:text-text">
      <ArrowLeft class="w-3.5 h-3.5" />
      返回设置
    </RouterLink>

    <header class="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <h1 class="text-2xl font-semibold text-text tracking-tight flex items-center gap-2">
          <ScrollText class="w-5 h-5 text-text-dim" />
          审计日志
        </h1>
        <p class="mt-1 text-sm text-text-dim">{{ audit.items.length }} 条事件记录</p>
      </div>
    </header>

    <div class="relative">
      <Filter class="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-dim" />
      <input
        v-model="filter"
        type="text"
        placeholder="过滤事件类型,例如 auth / email / job"
        class="w-full h-10 pl-9 pr-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm"
      />
    </div>

    <section class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
      <ul class="divide-y divide-border/30">
        <li v-for="entry in filtered" :key="entry.id" class="px-4 py-3 flex items-center gap-3">
          <Badge :variant="variantOf(entry.event)">{{ entry.event }}</Badge>
          <code
            v-if="entry.detail"
            class="flex-1 min-w-0 text-[11px] font-mono text-text-dim truncate"
          >{{ JSON.stringify(entry.detail) }}</code>
          <span v-else class="flex-1" />
          <span
            class="shrink-0 text-[10.5px] text-text-dim tabular-nums"
            :title="formatDate(entry.createdAt)"
          >{{ formatRelative(entry.createdAt) }}</span>
        </li>
      </ul>
      <EmptyState v-if="!filtered.length" :icon="ScrollText" title="没有匹配的事件" :description="filter ? '换个关键字试试' : '审计流水为空'" compact />
    </section>
  </div>
</template>
