<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { ArrowLeft, ArrowDown, ArrowUp, Brain } from 'lucide-vue-next'
import { useEmailsStore } from '@/stores/emails'
import { formatDate } from '@/utils/format'
import Badge from '@/components/common/Badge.vue'

const route = useRoute()
const emails = useEmailsStore()

const email = computed(() => emails.byId(String(route.params.id ?? '')))
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-3xl mx-auto space-y-5">
    <RouterLink
      :to="{ name: 'emails' }"
      class="inline-flex items-center gap-1.5 text-xs text-text-dim hover:text-text"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      返回邮件列表
    </RouterLink>

    <article v-if="email" class="space-y-5">
      <header class="space-y-3">
        <div class="flex items-center gap-2">
          <span
            class="w-8 h-8 rounded-lg flex items-center justify-center"
            :class="email.direction === 'inbound' ? 'bg-accent/10 text-accent' : 'bg-success/10 text-success'"
          >
            <ArrowDown v-if="email.direction === 'inbound'" class="w-4 h-4" />
            <ArrowUp v-else class="w-4 h-4" />
          </span>
          <span class="text-xs font-semibold uppercase tracking-wider text-text-dim">
            {{ email.direction === 'inbound' ? '收件' : '发件' }}
          </span>
        </div>
        <h1 class="text-xl font-semibold text-text tracking-tight">{{ email.subject }}</h1>
        <div class="text-xs text-text-dim space-y-1">
          <p><span class="text-text-dim/70">From</span> · <span class="text-text font-mono">{{ email.fromAddr }}</span></p>
          <p><span class="text-text-dim/70">To</span> · <span class="text-text font-mono">{{ email.toAddr }}</span></p>
          <p><span class="text-text-dim/70">Date</span> · {{ formatDate(email.createdAt) }}</p>
        </div>
        <div v-if="email.smtpStatus" class="pt-1">
          <Badge
            v-if="email.smtpStatus === 'failed'"
            variant="danger"
            dot
          >
            发送失败{{ email.error ? ` · ${email.error}` : '' }}
          </Badge>
          <Badge v-else-if="email.smtpStatus === 'sent'" variant="success" dot>已发送</Badge>
        </div>
      </header>

      <section class="p-5 bg-surface/40 border border-border/50 rounded-xl">
        <pre class="text-sm text-text whitespace-pre-wrap font-sans leading-relaxed">{{ email.bodyText }}</pre>
      </section>

      <section
        v-if="email.classification"
        class="p-4 bg-accent/5 border border-accent/20 rounded-xl space-y-2"
      >
        <h3 class="text-xs font-semibold uppercase tracking-wider text-accent flex items-center gap-2">
          <Brain class="w-3.5 h-3.5" />
          LLM 分类结果
        </h3>
        <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          <div><span class="text-text-dim">紧急度</span> · <span class="text-text font-semibold">{{ email.classification.urgency }}</span></div>
          <div><span class="text-text-dim">类型</span> · <span class="text-text font-semibold">{{ email.classification.taskType }}</span></div>
          <div><span class="text-text-dim">项目</span> · <span class="text-text font-semibold">{{ email.classification.projectHint ?? '—' }}</span></div>
          <div><span class="text-text-dim">标题</span> · <span class="text-text font-semibold">{{ email.classification.title }}</span></div>
        </div>
        <div class="pt-1 text-xs">
          <p class="text-text-dim">判断依据</p>
          <p class="text-text/80 mt-0.5 italic leading-relaxed">{{ email.classification.reasoning }}</p>
        </div>
      </section>
    </article>
    <div v-else class="py-12 text-center text-sm text-text-dim">邮件不存在</div>
  </div>
</template>
