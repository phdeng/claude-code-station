<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Filter, Plus, Sparkles, X } from 'lucide-vue-next'
import KanbanBoard from '@/components/kanban/KanbanBoard.vue'
import NewTaskDialog from '@/components/kanban/NewTaskDialog.vue'
import TaskDetailModal from '@/components/kanban/TaskDetailModal.vue'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import { useTasksStore } from '@/stores/tasks'
import { useProjectsStore } from '@/stores/projects'
import { presetProjectColor } from '@/utils/colors'
import { onKeyStroke } from '@vueuse/core'

const tasksStore = useTasksStore()
const projectsStore = useProjectsStore()
const route = useRoute()
const router = useRouter()

const dialogOpen = ref(false)
const selectedProjectId = ref<string>('')

const filteredTasks = computed(() => {
  if (!selectedProjectId.value) return tasksStore.active
  return tasksStore.active.filter((t) => t.projectId === selectedProjectId.value)
})

const counts = computed(() => {
  const c = { pending: 0, running: 0, done: 0, failed: 0, cancelled: 0 }
  for (const t of filteredTasks.value) c[t.status]++
  return c
})
const urgentPending = computed(
  () =>
    filteredTasks.value.filter((t) => t.status === 'pending' && t.urgency === 'urgent').length,
)

const selectedProject = computed(() =>
  selectedProjectId.value ? projectsStore.byId(selectedProjectId.value) : undefined,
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
      <div class="flex items-center gap-3 flex-wrap">
        <!-- Project filter -->
        <div class="relative inline-flex items-center">
          <span
            v-if="selectedProject"
            class="w-2 h-2 rounded-full absolute left-2.5 pointer-events-none"
            :style="{ backgroundColor: presetProjectColor(selectedProject.id) }"
          />
          <Filter v-else class="w-3.5 h-3.5 text-text-dim pointer-events-none absolute left-2.5" />
          <select
            v-model="selectedProjectId"
            aria-label="按项目筛选任务"
            class="h-8 pl-7 pr-8 rounded-lg bg-surface-2/40 border border-border/50 text-xs text-text focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition appearance-none cursor-pointer max-w-[220px] truncate"
            :class="selectedProjectId ? 'border-accent/40' : ''"
          >
            <option value="">全部项目</option>
            <option v-for="p in projectsStore.active" :key="p.id" :value="p.id">
              {{ p.name }}
            </option>
          </select>
          <button
            v-if="selectedProjectId"
            type="button"
            aria-label="清除项目筛选"
            class="absolute right-1 w-6 h-6 inline-flex items-center justify-center rounded-md text-text-dim hover:text-text hover:bg-surface-2/80 transition"
            @click="selectedProjectId = ''"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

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
      <KanbanBoard :project-id="selectedProjectId || undefined" @quick-add="dialogOpen = true" />
    </div>

    <NewTaskDialog v-model="dialogOpen" :default-project-id="selectedProjectId || undefined" />
    <TaskDetailModal :task-id="modalTaskId" @close="closeModal" />
  </div>
</template>
