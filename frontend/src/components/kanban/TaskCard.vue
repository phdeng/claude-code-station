<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Mail, User, Rocket } from 'lucide-vue-next'
import type { Task } from '@/types'
import { formatRelative } from '@/utils/format'
import { presetProjectColor } from '@/utils/colors'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { useToast } from '@/composables/useToast'
import Badge from '@/components/common/Badge.vue'
import TaskActionsMenu from './TaskActionsMenu.vue'

const props = defineProps<{ task: Task }>()

const router = useRouter()
const projects = useProjectsStore()
const tasksStore = useTasksStore()
const toast = useToast()

const project = computed(() => projects.byId(props.task.projectId))
const accentColor = computed(() => presetProjectColor(props.task.projectId))

const sourceIcon = computed(() => {
  switch (props.task.source) {
    case 'email':
      return Mail
    case 'rerun':
      return Rocket
    default:
      return User
  }
})

function openDetail() {
  router.push({ name: 'task-detail', params: { id: props.task.id } })
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    openDetail()
  }
}

async function onRerun() {
  try {
    const created = await tasksStore.rerunTask(props.task.id)
    if (created) toast.success('已重做', { description: `已创建新任务 #${created.id.slice(-6)}` })
  } catch (err) {
    toast.danger('重做失败', { description: String(err) })
  }
}

async function onCancel() {
  await tasksStore.cancelTask(props.task.id)
  toast.info('任务已取消')
}

async function onDelete() {
  const taskId = props.task.id
  try {
    await tasksStore.removeTask(taskId)
    toast.info('已删除', {
      description: props.task.title,
      duration: 6000,
      action: {
        label: '撤销',
        onClick: () => {
          void tasksStore.restoreTask(taskId)
        },
      },
    })
  } catch (err) {
    toast.danger('删除失败', { description: String(err) })
  }
}

function onMove(target: Parameters<typeof tasksStore.updateStatus>[1]) {
  tasksStore.updateStatus(props.task.id, target)
}
</script>

<template>
  <article
    role="button"
    tabindex="0"
    class="group relative bg-surface border border-border/60 rounded-xl overflow-hidden cursor-pointer transition-all duration-150 hover:border-accent/40 hover:shadow-card-hover hover:-translate-y-px focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:border-accent/60"
    @click="openDetail"
    @keydown="onKeyDown"
  >
    <!-- 项目色条 -->
    <div class="absolute top-0 left-0 right-0 h-[2px]" :style="{ backgroundColor: accentColor }" />

    <div class="p-3.5 pt-4 space-y-2.5">
      <div class="flex items-start gap-2">
        <h3 class="flex-1 text-[13px] font-semibold text-text leading-snug line-clamp-2 tracking-tight">
          {{ task.title }}
        </h3>
        <TaskActionsMenu
          :current-status="task.status"
          @rerun="onRerun"
          @cancel="onCancel"
          @delete="onDelete"
          @move="onMove"
        />
      </div>

      <p v-if="task.prompt" class="text-[11.5px] text-text-dim line-clamp-2 leading-relaxed">
        {{ task.prompt }}
      </p>

      <div class="flex items-center gap-1.5 flex-wrap pt-1">
        <Badge v-if="task.urgency === 'urgent'" variant="urgent">紧急</Badge>
        <span
          v-if="project"
          class="inline-flex items-center gap-1 h-5 px-1.5 rounded-md bg-surface-2/60 text-[10.5px] font-medium text-text-dim max-w-[140px]"
        >
          <span class="w-1.5 h-1.5 rounded-full" :style="{ backgroundColor: accentColor }" />
          <span class="truncate">{{ project.name }}</span>
        </span>
        <component :is="sourceIcon" class="w-3 h-3 text-text-dim/70" />
        <span class="ml-auto text-[10.5px] text-text-dim tabular-nums">
          {{ formatRelative(task.createdAt) }}
        </span>
      </div>
    </div>
  </article>
</template>
