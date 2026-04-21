<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Sparkles } from 'lucide-vue-next'
import KanbanBoard from '@/components/kanban/KanbanBoard.vue'
import NewTaskDialog from '@/components/kanban/NewTaskDialog.vue'
import TaskDetailModal from '@/components/kanban/TaskDetailModal.vue'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import { useTasksStore } from '@/stores/tasks'
import { onKeyStroke } from '@vueuse/core'

const tasksStore = useTasksStore()
const route = useRoute()
const router = useRouter()

const dialogOpen = ref(false)

const counts = computed(() => tasksStore.counts())
const urgentPending = computed(() =>
  tasksStore.byStatus.pending.filter((t) => t.urgency === 'urgent').length,
)

// 模态路由:当子路由 /tasks/:id 匹配时,渲染 TaskDetailModal
const modalTaskId = computed(() => {
  if (route.name === 'task-detail') return String(route.params.id ?? '')
  return ''
})

function closeModal() {
  router.push({ name: 'tasks-board' })
}

// 快捷键:c = 新建
onKeyStroke('c', (e) => {
  const target = e.target as HTMLElement
  if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return
  e.preventDefault()
  dialogOpen.value = true
})
</script>

<template>
  <div class="h-full flex flex-col">
    <!-- Sub header -->
    <div class="shrink-0 px-4 md:px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
      <div class="flex items-center gap-2.5">
        <div class="text-xs text-text-dim flex items-center gap-2 flex-wrap">
          <span class="inline-flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full bg-accent" />
            待办 <b class="text-text tabular-nums">{{ counts.pending }}</b>
          </span>
          <span class="text-text-dim/40">·</span>
          <span class="inline-flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full bg-warning" />
            执行中 <b class="text-text tabular-nums">{{ counts.running }}</b>
          </span>
          <span class="text-text-dim/40">·</span>
          <span class="inline-flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full bg-success" />
            已完成 <b class="text-text tabular-nums">{{ counts.done }}</b>
          </span>
          <Badge v-if="urgentPending" variant="urgent" class="ml-1">
            {{ urgentPending }} 紧急待办
          </Badge>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <span class="hidden md:inline-flex items-center gap-1 px-2 py-1 text-[10px] rounded bg-surface-2/50 text-text-dim">
          <Sparkles class="w-3 h-3" />
          拖拽卡片可切换状态 · 按 <kbd class="px-1 rounded bg-surface font-mono">c</kbd> 创建
        </span>
        <Button @click="dialogOpen = true">
          <template #prefix><Plus class="w-3.5 h-3.5" /></template>
          新建任务
        </Button>
      </div>
    </div>

    <!-- Board -->
    <div class="flex-1 min-h-0">
      <KanbanBoard @quick-add="dialogOpen = true" />
    </div>

    <NewTaskDialog v-model="dialogOpen" />
    <TaskDetailModal :task-id="modalTaskId" @close="closeModal" />
  </div>
</template>
