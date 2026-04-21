<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import {
  ArrowLeft,
  RotateCcw,
  Ban,
  Trash2,
  Clock,
  Inbox,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-vue-next'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'
import { formatRelative, formatDate, formatDuration } from '@/utils/format'
import { presetProjectColor } from '@/utils/colors'
import { TASK_STATUS_LABELS } from '@/types'
import Badge from '@/components/common/Badge.vue'
import Button from '@/components/common/Button.vue'

const route = useRoute()
const tasksStore = useTasksStore()
const projects = useProjectsStore()
const toast = useToast()

const task = computed(() => tasksStore.byId(String(route.params.id ?? '')))
const project = computed(() => (task.value ? projects.byId(task.value.projectId) : undefined))
const accent = computed(() => (task.value ? presetProjectColor(task.value.projectId) : '#3b82f6'))

const statusIcon = {
  pending: Inbox,
  running: PlayCircle,
  done: CheckCircle2,
  failed: AlertTriangle,
  cancelled: Ban,
}
const statusVariant = {
  pending: 'accent',
  running: 'warning',
  done: 'success',
  failed: 'danger',
  cancelled: 'default',
} as const

const duration = computed(() => {
  if (!task.value?.startedAt) return null
  const end = task.value.completedAt ?? Date.now()
  return formatDuration(end - task.value.startedAt)
})

async function onRerun() {
  if (!task.value) return
  const created = await tasksStore.rerunTask(task.value.id)
  if (created) toast.success('已创建重做任务', { description: `#${created.id.slice(-6)}` })
}
async function onCancel() {
  if (!task.value) return
  await tasksStore.cancelTask(task.value.id)
  toast.info('任务已取消')
}
async function onDelete() {
  if (!task.value) return
  const title = task.value.title
  await tasksStore.removeTask(task.value.id)
  toast.info('已删除', { description: title })
}
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-4xl mx-auto space-y-5">
    <RouterLink
      :to="{ name: 'tasks-board' }"
      class="inline-flex items-center gap-1.5 text-xs text-text-dim hover:text-text"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      返回看板
    </RouterLink>

    <template v-if="task">
      <header class="flex items-start gap-4">
        <div
          class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          :style="{ backgroundColor: `color-mix(in srgb, ${accent} 18%, transparent)` }"
        >
          <component :is="statusIcon[task.status]" class="w-5 h-5" :style="{ color: accent }" />
        </div>
        <div class="flex-1 min-w-0 space-y-1.5">
          <h1 class="text-xl font-semibold text-text tracking-tight">{{ task.title }}</h1>
          <div class="flex items-center gap-1.5 flex-wrap">
            <Badge :variant="statusVariant[task.status]" dot>{{ TASK_STATUS_LABELS[task.status] }}</Badge>
            <Badge v-if="task.urgency === 'urgent'" variant="urgent">紧急</Badge>
            <span
              v-if="project"
              class="inline-flex items-center gap-1 h-5 px-1.5 rounded-md bg-surface-2/60 text-[11px] font-medium text-text-dim"
            >
              <span class="w-1.5 h-1.5 rounded-full" :style="{ backgroundColor: accent }" />
              {{ project.name }}
            </span>
            <span class="text-[11px] text-text-dim">#{{ task.id.slice(-6) }}</span>
          </div>
        </div>
      </header>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div class="md:col-span-2 space-y-4">
          <section class="space-y-2">
            <h3 class="text-[11px] uppercase tracking-wider text-text-dim font-semibold">指令</h3>
            <pre class="p-4 rounded-lg bg-surface/40 border border-border/40 text-[12.5px] text-text font-mono leading-relaxed whitespace-pre-wrap">{{ task.prompt }}</pre>
          </section>

          <section class="space-y-2">
            <h3 class="text-[11px] uppercase tracking-wider text-text-dim font-semibold">对话历史</h3>
            <div
              v-if="!task.turns.length"
              class="p-5 rounded-lg bg-surface-2/20 border border-dashed border-border/40 text-center text-xs text-text-dim"
            >
              尚无对话历史 — backend 接入后 Claude 每次响应落入此处
            </div>
          </section>

          <section v-if="task.error" class="space-y-2">
            <h3 class="text-[11px] uppercase tracking-wider text-danger font-semibold">错误</h3>
            <p class="p-3.5 rounded-lg bg-danger/10 border border-danger/30 text-[12.5px] text-danger font-mono">
              {{ task.error }}
            </p>
          </section>
        </div>

        <aside class="space-y-3">
          <div class="p-4 rounded-lg bg-surface/40 border border-border/40 space-y-2 text-xs">
            <div class="flex justify-between gap-2"><span class="text-text-dim">来源</span><span class="text-text font-medium">{{ task.source }}</span></div>
            <div class="flex justify-between gap-2"><span class="text-text-dim">创建</span><span class="text-text tabular-nums" :title="formatDate(task.createdAt)">{{ formatRelative(task.createdAt) }}</span></div>
            <div v-if="task.startedAt" class="flex justify-between gap-2"><span class="text-text-dim">开始</span><span class="text-text tabular-nums">{{ formatRelative(task.startedAt) }}</span></div>
            <div v-if="task.completedAt" class="flex justify-between gap-2"><span class="text-text-dim">完成</span><span class="text-text tabular-nums">{{ formatRelative(task.completedAt) }}</span></div>
            <div v-if="duration" class="flex justify-between gap-2"><span class="text-text-dim flex items-center gap-1"><Clock class="w-3 h-3" />耗时</span><span class="text-text tabular-nums">{{ duration }}</span></div>
            <div v-if="typeof task.exitCode === 'number'" class="flex justify-between gap-2"><span class="text-text-dim">exit code</span><span :class="task.exitCode === 0 ? 'text-success' : 'text-danger'" class="font-mono font-semibold">{{ task.exitCode }}</span></div>
          </div>
          <div class="space-y-2">
            <Button full-width variant="secondary" @click="onRerun">
              <template #prefix><RotateCcw class="w-3.5 h-3.5" /></template>
              重做
            </Button>
            <Button v-if="task.status === 'running' || task.status === 'pending'" full-width variant="secondary" @click="onCancel">
              <template #prefix><Ban class="w-3.5 h-3.5" /></template>
              取消
            </Button>
            <Button full-width variant="danger" @click="onDelete">
              <template #prefix><Trash2 class="w-3.5 h-3.5" /></template>
              删除
            </Button>
          </div>
        </aside>
      </div>
    </template>
    <div v-else class="py-16 text-center text-sm text-text-dim">任务不存在</div>
  </div>
</template>
