<script setup lang="ts">
import { computed } from 'vue'
import type { TaskStatus } from '@/types'
import { useTasksStore } from '@/stores/tasks'
import KanbanColumn from './KanbanColumn.vue'

const COLUMNS: TaskStatus[] = ['pending', 'running', 'done', 'failed']

defineEmits<{ quickAdd: [] }>()

const tasksStore = useTasksStore()
const byStatus = computed(() => tasksStore.byStatus)
</script>

<template>
  <div class="h-full flex gap-3 overflow-x-auto overflow-y-hidden px-4 md:px-6 pb-4 snap-x snap-mandatory md:snap-none">
    <div
      v-for="col in COLUMNS"
      :key="col"
      class="snap-start shrink-0 w-[85vw] sm:w-[320px] md:w-auto md:flex-1 md:min-w-[260px] h-full flex flex-col"
    >
      <KanbanColumn
        :status="col"
        :tasks="byStatus[col]"
        @quick-add="$emit('quickAdd')"
      />
    </div>
  </div>
</template>
