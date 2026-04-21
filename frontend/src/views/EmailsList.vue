<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { Mail, ArrowDown, ArrowUp, Plus } from 'lucide-vue-next'
import { useEmailsStore } from '@/stores/emails'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import SegmentedControl from '@/components/common/SegmentedControl.vue'
import { formatRelative } from '@/utils/format'

const emails = useEmailsStore()
const filter = ref<'all' | 'inbound' | 'outbound'>('all')

const list = computed(() => {
  if (filter.value === 'inbound') return emails.inbound
  if (filter.value === 'outbound') return emails.outbound
  return emails.sorted
})
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-5">
    <header class="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <h1 class="text-2xl font-semibold text-text tracking-tight">邮件</h1>
        <p class="mt-1 text-sm text-text-dim">
          所有收发邮件 · 24h 内 {{ emails.last24h.length }} 封
        </p>
      </div>
      <RouterLink :to="{ name: 'email-compose' }">
        <Button>
          <template #prefix><Plus class="w-3.5 h-3.5" /></template>
          撰写邮件
        </Button>
      </RouterLink>
    </header>

    <SegmentedControl
      v-model="filter"
      :options="[
        { value: 'all', label: '全部', count: emails.sorted.length },
        { value: 'inbound', label: '收件', count: emails.inbound.length },
        { value: 'outbound', label: '发件', count: emails.outbound.length },
      ]"
    />

    <section class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden divide-y divide-border/30">
      <RouterLink
        v-for="e in list"
        :key="e.id"
        :to="{ name: 'email-detail', params: { id: e.id } }"
        class="flex items-start gap-3 px-4 py-3 hover:bg-surface/60 transition"
      >
        <div
          class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          :class="e.direction === 'inbound' ? 'bg-accent/10 text-accent' : 'bg-success/10 text-success'"
        >
          <ArrowDown v-if="e.direction === 'inbound'" class="w-4 h-4" />
          <ArrowUp v-else class="w-4 h-4" />
        </div>
        <div class="flex-1 min-w-0 space-y-0.5">
          <div class="flex items-center gap-2">
            <p class="text-sm font-medium text-text truncate flex-1">{{ e.subject }}</p>
            <span class="text-[10.5px] text-text-dim tabular-nums shrink-0">{{ formatRelative(e.createdAt) }}</span>
          </div>
          <p class="text-xs text-text-dim truncate">
            {{ e.direction === 'inbound' ? '来自' : '发往' }}
            <span class="text-text">{{ e.direction === 'inbound' ? e.fromAddr : e.toAddr }}</span>
          </p>
          <div class="flex items-center gap-1.5 flex-wrap pt-1">
            <Badge v-if="e.classification?.urgency === 'urgent'" variant="urgent">紧急</Badge>
            <Badge v-if="e.classification?.taskType" variant="accent">
              {{ e.classification.taskType }}
            </Badge>
            <Badge v-if="e.smtpStatus === 'failed'" variant="danger" dot>发送失败</Badge>
            <Badge v-else-if="e.smtpStatus === 'sent'" variant="success" dot>已发送</Badge>
          </div>
        </div>
      </RouterLink>
      <div v-if="!list.length" class="py-12 text-center text-sm text-text-dim flex flex-col items-center gap-2">
        <Mail class="w-8 h-8 opacity-40" />
        暂无邮件
      </div>
    </section>
  </div>
</template>
