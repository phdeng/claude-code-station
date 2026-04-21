<script setup lang="ts">
import { computed, ref } from 'vue'
import { vAutoAnimate } from '@formkit/auto-animate/vue'
import { VueDraggable } from 'vue-draggable-plus'
import { Inbox, PlayCircle, CheckCircle2, AlertTriangle, Plus } from 'lucide-vue-next'
import type { Task, TaskStatus } from '@/types'
import { TASK_STATUS_LABELS } from '@/types'
import { useTasksStore } from '@/stores/tasks'
import TaskCard from './TaskCard.vue'
import ColumnEmptyState from './ColumnEmptyState.vue'
import IconButton from '@/components/common/IconButton.vue'

const props = defineProps<{ status: TaskStatus; tasks: Task[] }>()
const emit = defineEmits<{ quickAdd: [] }>()

const tasksStore = useTasksStore()

const iconMap = {
  pending: Inbox,
  running: PlayCircle,
  done: CheckCircle2,
  failed: AlertTriangle,
  cancelled: Inbox,
}
const dotColorMap = {
  pending: 'bg-accent',
  running: 'bg-warning',
  done: 'bg-success',
  failed: 'bg-danger',
  cancelled: 'bg-text-dim',
}

const list = computed<Task[]>({
  get: () => props.tasks,
  set: (newList) => {
    // 拖入/拖出时,vue-draggable-plus 会调用 setter,修正任何 status 不匹配的任务
    for (const t of newList) {
      if (t.status !== props.status && !t.deletedAt) {
        tasksStore.updateStatus(t.id, props.status)
      }
    }
  },
})

const count = computed(() => props.tasks.length)
const warn = computed(() => props.status === 'pending' && count.value >= 5)

const isDragOver = ref(false)
</script>

<template>
  <section
    class="flex flex-col bg-surface/40 border border-border/50 rounded-2xl overflow-hidden min-h-[320px] transition-colors duration-150"
    :class="isDragOver ? 'border-accent/50 bg-accent/[0.04]' : ''"
  >
    <header class="px-4 py-3 flex items-center justify-between gap-2 border-b border-border/50">
      <div class="flex items-center gap-2 min-w-0">
        <component :is="iconMap[status]" class="w-4 h-4 text-text-dim shrink-0" :stroke-width="2" />
        <h2 class="text-sm font-semibold text-text tracking-tight truncate">
          {{ TASK_STATUS_LABELS[status] }}
        </h2>
        <span
          class="inline-flex items-center justify-center min-w-[22px] h-[20px] px-1.5 rounded-md text-[10.5px] tabular-nums font-semibold"
          :class="warn ? 'bg-warning/15 text-warning' : 'bg-surface-2/60 text-text-dim'"
        >
          {{ count }}
        </span>
        <span class="w-1.5 h-1.5 rounded-full" :class="dotColorMap[status]" />
      </div>
      <IconButton
        v-if="status === 'pending'"
        size="sm"
        aria-label="快速新建任务"
        @click="emit('quickAdd')"
      >
        <Plus class="w-4 h-4" />
      </IconButton>
    </header>

    <div class="flex-1 overflow-y-auto px-3 pb-3 pt-3 min-h-0" style="touch-action: pan-y">
      <VueDraggable
        v-model="list"
        group="cc-station-tasks"
        :animation="200"
        :force-fallback="true"
        :touch-start-threshold="5"
        ghost-class="kanban-ghost"
        chosen-class="kanban-chosen"
        drag-class="kanban-drag"
        item-key="id"
        class="flex flex-col gap-2 min-h-[240px]"
        @start="isDragOver = false"
        @add="isDragOver = false"
        @remove="isDragOver = false"
      >
        <TaskCard
          v-for="task in list"
          :key="task.id"
          :task="task"
          v-auto-animate
        />
      </VueDraggable>
      <ColumnEmptyState v-if="!list.length" :status="status" />
    </div>
  </section>
</template>

<style scoped>
:deep(.kanban-ghost) {
  opacity: 0;
}
:deep(.kanban-chosen) {
  cursor: grabbing;
}
:deep(.kanban-drag) {
  transform: rotate(2deg) scale(1.02);
  box-shadow: 0 24px 48px -12px rgb(0 0 0 / 0.5);
  border-color: rgb(var(--accent) / 0.6);
  cursor: grabbing;
}
</style>
