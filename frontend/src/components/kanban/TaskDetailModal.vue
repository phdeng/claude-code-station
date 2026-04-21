<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { RotateCcw, Ban, Trash2, ExternalLink, Clock, PlayCircle, CheckCircle2, AlertTriangle, Inbox } from 'lucide-vue-next'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'
import { formatRelative, formatDate, formatDuration } from '@/utils/format'
import { presetProjectColor } from '@/utils/colors'
import { TASK_STATUS_LABELS } from '@/types'
import Modal from '@/components/common/Modal.vue'
import Badge from '@/components/common/Badge.vue'
import Button from '@/components/common/Button.vue'

const props = defineProps<{ taskId: string }>()
const emit = defineEmits<{ close: [] }>()

const router = useRouter()
const tasksStore = useTasksStore()
const projects = useProjectsStore()
const toast = useToast()

const open = computed({
  get: () => !!props.taskId,
  set: (v) => {
    if (!v) emit('close')
  },
})

const task = computed(() => (props.taskId ? tasksStore.byId(props.taskId) : undefined))
const project = computed(() => (task.value ? projects.byId(task.value.projectId) : undefined))
const accent = computed(() =>
  task.value ? presetProjectColor(task.value.projectId) : 'transparent',
)

const statusIconMap = {
  pending: Inbox,
  running: PlayCircle,
  done: CheckCircle2,
  failed: AlertTriangle,
  cancelled: Ban,
}
const statusVariantMap = {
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
  try {
    const created = await tasksStore.rerunTask(task.value.id)
    if (created) {
      toast.success('已重做', { description: `新任务 #${created.id.slice(-6)}` })
      emit('close')
    }
  } catch (err) {
    toast.danger('重做失败', { description: String(err) })
  }
}

async function onCancel() {
  if (!task.value) return
  await tasksStore.cancelTask(task.value.id)
  toast.info('任务已取消')
}

async function onDelete() {
  if (!task.value) return
  const taskId = task.value.id
  const title = task.value.title
  try {
    await tasksStore.removeTask(taskId)
    toast.info('已删除', {
      description: title,
      duration: 6000,
      action: {
        label: '撤销',
        onClick: () => {
          void tasksStore.restoreTask(taskId)
        },
      },
    })
    emit('close')
  } catch (err) {
    toast.danger('删除失败', { description: String(err) })
  }
}

function goFullPage() {
  // 跳到独立详情页(TaskDetail.vue,非 modal)
  if (!task.value) return
  router.push({ name: 'task-detail-full', params: { id: task.value.id } })
}
</script>

<template>
  <Modal v-model="open" size="xl" hide-close :close-on-backdrop="true">
    <template v-if="task">
      <!-- Custom header -->
      <div class="px-6 pt-5 pb-4 border-b border-border/60 -mx-5 -mt-5 mb-5">
        <div class="flex items-start gap-3">
          <div
            class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            :style="{
              backgroundColor: `color-mix(in srgb, ${accent} 18%, transparent)`,
            }"
          >
            <component :is="statusIconMap[task.status]" class="w-4 h-4" :style="{ color: accent }" />
          </div>
          <div class="flex-1 min-w-0 space-y-1.5">
            <h2 class="text-base font-semibold text-text leading-snug tracking-tight">
              {{ task.title }}
            </h2>
            <div class="flex items-center gap-2 flex-wrap">
              <Badge :variant="statusVariantMap[task.status]" dot>
                {{ TASK_STATUS_LABELS[task.status] }}
              </Badge>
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
        </div>
      </div>

      <!-- Body grid -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div class="md:col-span-2 space-y-4">
          <section class="space-y-1.5">
            <h3 class="text-[11px] uppercase tracking-wider text-text-dim font-semibold">
              指令
            </h3>
            <pre
              class="p-3.5 rounded-lg bg-surface-2/40 border border-border/40 text-[12.5px] text-text font-mono leading-relaxed whitespace-pre-wrap break-words max-h-[200px] overflow-y-auto"
            >{{ task.prompt }}</pre>
          </section>

          <section v-if="task.turns.length" class="space-y-1.5">
            <h3 class="text-[11px] uppercase tracking-wider text-text-dim font-semibold">
              对话历史
            </h3>
            <div class="space-y-2">
              <div
                v-for="turn in task.turns"
                :key="turn.id"
                class="p-3 rounded-lg bg-surface-2/30 border border-border/40"
              >
                <p class="text-sm text-text leading-relaxed whitespace-pre-wrap">{{ turn.text }}</p>
                <p class="mt-2 text-[10.5px] text-text-dim">
                  {{ formatRelative(turn.createdAt) }}
                </p>
              </div>
            </div>
          </section>
          <section v-else class="p-4 rounded-lg bg-surface-2/20 border border-dashed border-border/40 text-center">
            <p class="text-xs text-text-dim">
              尚无对话历史(待 backend 接入后,Claude 的每次响应会落入此处)
            </p>
          </section>

          <section v-if="task.error" class="space-y-1.5">
            <h3 class="text-[11px] uppercase tracking-wider text-danger font-semibold">错误</h3>
            <p class="p-3 rounded-lg bg-danger/10 border border-danger/30 text-[12.5px] text-danger font-mono">
              {{ task.error }}
            </p>
          </section>
        </div>

        <aside class="space-y-3">
          <div class="p-3.5 rounded-lg bg-surface-2/30 border border-border/40 space-y-2.5 text-xs">
            <div class="flex items-start justify-between gap-2">
              <span class="text-text-dim">来源</span>
              <span class="text-text font-medium">{{ task.source }}</span>
            </div>
            <div class="flex items-start justify-between gap-2">
              <span class="text-text-dim">创建</span>
              <span class="text-text tabular-nums" :title="formatDate(task.createdAt)">
                {{ formatRelative(task.createdAt) }}
              </span>
            </div>
            <div v-if="task.startedAt" class="flex items-start justify-between gap-2">
              <span class="text-text-dim">开始</span>
              <span class="text-text tabular-nums">{{ formatRelative(task.startedAt) }}</span>
            </div>
            <div v-if="task.completedAt" class="flex items-start justify-between gap-2">
              <span class="text-text-dim">完成</span>
              <span class="text-text tabular-nums">{{ formatRelative(task.completedAt) }}</span>
            </div>
            <div v-if="duration" class="flex items-start justify-between gap-2">
              <span class="text-text-dim flex items-center gap-1">
                <Clock class="w-3 h-3" />
                耗时
              </span>
              <span class="text-text tabular-nums">{{ duration }}</span>
            </div>
            <div v-if="typeof task.exitCode === 'number'" class="flex items-start justify-between gap-2">
              <span class="text-text-dim">exit code</span>
              <span
                class="font-mono font-semibold"
                :class="task.exitCode === 0 ? 'text-success' : 'text-danger'"
              >
                {{ task.exitCode }}
              </span>
            </div>
          </div>

          <div class="space-y-2">
            <Button full-width variant="secondary" @click="onRerun">
              <template #prefix><RotateCcw class="w-3.5 h-3.5" /></template>
              重做
            </Button>
            <Button
              v-if="task.status === 'running' || task.status === 'pending'"
              full-width
              variant="secondary"
              @click="onCancel"
            >
              <template #prefix><Ban class="w-3.5 h-3.5" /></template>
              取消任务
            </Button>
            <Button full-width variant="ghost" @click="goFullPage">
              <template #prefix><ExternalLink class="w-3.5 h-3.5" /></template>
              独立详情页
            </Button>
            <Button full-width variant="danger" @click="onDelete">
              <template #prefix><Trash2 class="w-3.5 h-3.5" /></template>
              删除
            </Button>
          </div>
        </aside>
      </div>
    </template>
    <div v-else class="py-12 text-center text-text-dim text-sm">任务不存在或已被删除</div>
  </Modal>
</template>
