<script setup lang="ts">
import { ref } from 'vue'
import { onClickOutside, onKeyStroke } from '@vueuse/core'
import {
  MoreHorizontal,
  RotateCcw,
  Ban,
  Trash2,
  ArrowRightToLine,
  Inbox,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-vue-next'
import type { TaskStatus } from '@/types'
import { TASK_STATUS_LABELS, TASK_STATUSES } from '@/types'
import IconButton from '@/components/common/IconButton.vue'

const props = defineProps<{ currentStatus: TaskStatus }>()
const emit = defineEmits<{
  rerun: []
  cancel: []
  delete: []
  move: [TaskStatus]
}>()

const open = ref(false)
const anchorRef = ref<HTMLElement>()
const menuRef = ref<HTMLElement>()

onClickOutside(menuRef, () => (open.value = false), { ignore: [anchorRef] })
onKeyStroke('Escape', () => (open.value = false))

const statusIcons = {
  pending: Inbox,
  running: PlayCircle,
  done: CheckCircle2,
  failed: AlertTriangle,
  cancelled: Ban,
}

function onToggle(e: Event) {
  e.stopPropagation()
  open.value = !open.value
}

function doAction(action: () => void) {
  open.value = false
  action()
}
</script>

<template>
  <div ref="anchorRef" class="relative" @click.stop>
    <IconButton
      size="sm"
      aria-label="任务操作"
      :class="open ? 'bg-surface-2/60 text-text' : ''"
      @click="onToggle"
    >
      <MoreHorizontal class="w-4 h-4" />
    </IconButton>
    <Transition name="fade">
      <div
        v-if="open"
        ref="menuRef"
        class="absolute right-0 top-full mt-1 z-30 min-w-[200px] rounded-lg bg-surface border border-border/70 shadow-pop py-1 text-sm"
        role="menu"
      >
        <button
          type="button"
          role="menuitem"
          class="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-surface-2/60 text-text"
          @click="doAction(() => emit('rerun'))"
        >
          <RotateCcw class="w-3.5 h-3.5 text-text-dim" />
          重做
        </button>
        <button
          v-if="currentStatus === 'running' || currentStatus === 'pending'"
          type="button"
          role="menuitem"
          class="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-surface-2/60 text-text"
          @click="doAction(() => emit('cancel'))"
        >
          <Ban class="w-3.5 h-3.5 text-text-dim" />
          取消
        </button>

        <div class="my-1 h-px bg-border/50" />

        <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-text-dim/70 font-semibold flex items-center gap-1">
          <ArrowRightToLine class="w-3 h-3" />
          移动到
        </div>
        <button
          v-for="s in TASK_STATUSES.filter((x) => x !== props.currentStatus)"
          :key="s"
          type="button"
          role="menuitem"
          class="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-surface-2/60 text-text"
          @click="doAction(() => emit('move', s))"
        >
          <component :is="statusIcons[s]" class="w-3.5 h-3.5 text-text-dim" />
          {{ TASK_STATUS_LABELS[s] }}
        </button>

        <div class="my-1 h-px bg-border/50" />

        <button
          type="button"
          role="menuitem"
          class="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-danger/10 text-danger"
          @click="doAction(() => emit('delete'))"
        >
          <Trash2 class="w-3.5 h-3.5" />
          删除
        </button>
      </div>
    </Transition>
  </div>
</template>
