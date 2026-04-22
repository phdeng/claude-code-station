<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Mail,
  MessageCircle,
  PlayCircle,
  Plus,
  Server,
  TrendingUp,
  Zap,
} from 'lucide-vue-next'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useEmailsStore } from '@/stores/emails'
import { useWechatStore } from '@/stores/wechat'
import { useAuditStore } from '@/stores/audit'
import { formatRelative } from '@/utils/format'
import { presetProjectColor } from '@/utils/colors'
import Badge from '@/components/common/Badge.vue'
import Button from '@/components/common/Button.vue'

const tasks = useTasksStore()
const projects = useProjectsStore()
const emails = useEmailsStore()
const wechat = useWechatStore()
const audit = useAuditStore()

const counts = computed(() => tasks.counts())
const urgentPending = computed(() =>
  tasks.byStatus.pending.filter((t) => t.urgency === 'urgent').length,
)

const activeProjects = computed(() =>
  projects.active
    .map((p) => ({
      ...p,
      tasks: tasks.byProjectId(p.id),
      running: tasks.byProjectId(p.id).filter((t) => t.status === 'running'),
      pending: tasks.byProjectId(p.id).filter((t) => t.status === 'pending'),
    }))
    .sort((a, b) => (b.running.length + b.pending.length) - (a.running.length + a.pending.length)),
)

const recentActivity = computed(() => {
  const events: Array<{
    id: string
    ts: number
    icon: typeof Activity
    label: string
    detail?: string
    variant: 'info' | 'success' | 'warning' | 'danger'
  }> = []

  for (const t of tasks.active.slice(0, 20)) {
    events.push({
      id: `task_${t.id}`,
      ts: t.updatedAt,
      icon:
        t.status === 'done'
          ? CheckCircle2
          : t.status === 'failed'
          ? AlertCircle
          : t.status === 'running'
          ? PlayCircle
          : Activity,
      label:
        t.status === 'done'
          ? `任务完成 · ${t.title}`
          : t.status === 'failed'
          ? `任务失败 · ${t.title}`
          : t.status === 'running'
          ? `开始执行 · ${t.title}`
          : `任务入队 · ${t.title}`,
      detail: projects.byId(t.projectId)?.name,
      variant:
        t.status === 'done'
          ? 'success'
          : t.status === 'failed'
          ? 'danger'
          : t.status === 'running'
          ? 'warning'
          : 'info',
    })
  }
  for (const e of emails.sorted.slice(0, 8)) {
    events.push({
      id: `em_${e.id}`,
      ts: e.createdAt,
      icon: Mail,
      label: `${e.direction === 'inbound' ? '收件' : '发件'} · ${e.subject}`,
      variant: 'info',
    })
  }
  for (const w of wechat.sorted.slice(0, 8)) {
    events.push({
      id: `wx_${w.id}`,
      ts: w.createdAt,
      icon: MessageCircle,
      label: `${w.direction === 'inbound' ? '微信收到' : '微信发出'} · ${w.text.slice(0, 40) || `[${w.type}]`}`,
      variant: w.sendStatus === 'failed' ? 'danger' : 'info',
    })
  }
  for (const a of audit.sorted.slice(0, 5)) {
    events.push({
      id: `au_${a.id}`,
      ts: a.createdAt,
      icon: Server,
      label: a.event,
      variant: a.event.includes('failed') || a.event.includes('rejected') ? 'danger' : 'info',
    })
  }
  return events.sort((a, b) => b.ts - a.ts).slice(0, 15)
})

const variantColor = {
  info: 'text-accent bg-accent/10',
  success: 'text-success bg-success/10',
  warning: 'text-warning bg-warning/10',
  danger: 'text-danger bg-danger/10',
}
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-6">
    <!-- Header -->
    <header class="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <h1 class="text-2xl font-semibold text-text tracking-tight">工作站概览</h1>
        <p class="mt-1 text-sm text-text-dim">
          {{ projects.active.length }} 个活跃项目 · {{ counts.pending }} 待办 · {{ counts.running }} 执行中
        </p>
      </div>
      <RouterLink :to="{ name: 'tasks-board' }">
        <Button>
          <template #prefix><Plus class="w-3.5 h-3.5" /></template>
          新建任务
        </Button>
      </RouterLink>
    </header>

    <!-- Stats -->
    <section class="grid grid-cols-2 md:grid-cols-5 gap-3">
      <div class="p-4 bg-surface/60 border border-border/50 rounded-xl space-y-1">
        <div class="flex items-center gap-1.5 text-xs text-text-dim">
          <Activity class="w-3.5 h-3.5" />
          本周任务
        </div>
        <p class="text-2xl font-semibold text-text tabular-nums">{{ tasks.active.length }}</p>
      </div>
      <div class="p-4 bg-surface/60 border border-border/50 rounded-xl space-y-1">
        <div class="flex items-center gap-1.5 text-xs text-text-dim">
          <Clock class="w-3.5 h-3.5" />
          待审查
        </div>
        <p class="text-2xl font-semibold text-text tabular-nums">{{ counts.done }}</p>
      </div>
      <div class="p-4 bg-surface/60 border border-border/50 rounded-xl space-y-1">
        <div class="flex items-center gap-1.5 text-xs text-text-dim">
          <PlayCircle class="w-3.5 h-3.5" />
          活跃 Worker
        </div>
        <p class="text-2xl font-semibold text-text tabular-nums">
          {{ counts.running }}<span class="text-sm text-text-dim">/3</span>
        </p>
      </div>
      <div class="p-4 bg-surface/60 border border-border/50 rounded-xl space-y-1">
        <div class="flex items-center gap-1.5 text-xs text-text-dim">
          <Mail class="w-3.5 h-3.5" />
          24h 邮件
        </div>
        <p class="text-2xl font-semibold text-text tabular-nums">{{ emails.last24h.length }}</p>
      </div>
      <RouterLink
        :to="{ name: 'wechat' }"
        class="p-4 bg-surface/60 border border-border/50 rounded-xl space-y-1 hover:border-accent/40 transition"
      >
        <div class="flex items-center gap-1.5 text-xs text-text-dim">
          <MessageCircle class="w-3.5 h-3.5" />
          24h 微信
          <Badge
            v-if="wechat.status.status === 'online'"
            variant="success"
            size="sm"
            dot
          >
            online
          </Badge>
          <Badge v-else size="sm" variant="warning" dot>offline</Badge>
        </div>
        <p class="text-2xl font-semibold text-text tabular-nums">{{ wechat.last24h.length }}</p>
      </RouterLink>
    </section>

    <!-- Urgent alert -->
    <div
      v-if="urgentPending"
      class="p-4 bg-danger/10 border border-danger/30 rounded-xl flex items-center gap-3"
    >
      <Zap class="w-5 h-5 text-danger shrink-0" />
      <div class="flex-1">
        <p class="text-sm font-semibold text-text">{{ urgentPending }} 项紧急任务待办</p>
        <p class="text-xs text-text-dim mt-0.5">插队但不中断,当前任务完成后立即执行</p>
      </div>
      <RouterLink :to="{ name: 'tasks-board' }" class="text-xs text-danger font-semibold hover:underline">
        查看 →
      </RouterLink>
    </div>

    <!-- Two columns -->
    <section class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- Worker status -->
      <div class="lg:col-span-2 bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
        <header class="px-4 py-3 border-b border-border/50 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-text flex items-center gap-2">
            <Server class="w-4 h-4 text-text-dim" />
            Worker 状态
          </h2>
          <span class="text-[11px] text-text-dim">按项目</span>
        </header>
        <ul class="divide-y divide-border/40">
          <li v-for="p in activeProjects" :key="p.id" class="px-4 py-3 flex items-center gap-3">
            <span
              class="w-2 h-2 rounded-full shrink-0"
              :style="{ backgroundColor: presetProjectColor(p.id) }"
            />
            <div class="flex-1 min-w-0">
              <p class="text-sm font-medium text-text truncate">{{ p.name }}</p>
              <p class="text-[11px] text-text-dim mt-0.5 truncate">
                {{ p.lastClaudeActivityAt ? `最后活动 ${formatRelative(p.lastClaudeActivityAt)}` : '空闲' }}
              </p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <Badge v-if="p.running.length" variant="warning" dot>执行 {{ p.running[0]!.title.slice(0, 12) }}…</Badge>
              <Badge v-else-if="p.pending.length" variant="accent">{{ p.pending.length }} 待办</Badge>
              <Badge v-else variant="success" dot>空闲</Badge>
            </div>
          </li>
        </ul>
      </div>

      <!-- Activity feed -->
      <div class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
        <header class="px-4 py-3 border-b border-border/50 flex items-center gap-2">
          <TrendingUp class="w-4 h-4 text-text-dim" />
          <h2 class="text-sm font-semibold text-text">实时活动</h2>
        </header>
        <ul class="divide-y divide-border/30 max-h-[420px] overflow-y-auto">
          <li v-for="ev in recentActivity" :key="ev.id" class="px-4 py-2.5 flex gap-3">
            <div
              class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              :class="variantColor[ev.variant]"
            >
              <component :is="ev.icon" class="w-3.5 h-3.5" />
            </div>
            <div class="flex-1 min-w-0 space-y-0.5">
              <p class="text-xs text-text truncate">{{ ev.label }}</p>
              <p class="text-[10.5px] text-text-dim">
                {{ formatRelative(ev.ts) }}<span v-if="ev.detail"> · {{ ev.detail }}</span>
              </p>
            </div>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>
