<script setup lang="ts">
import { computed } from 'vue'
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-vue-next'
import { useToastsStore, type Toast } from '@/stores/toasts'

const store = useToastsStore()
const toasts = computed(() => store.items)

const iconMap = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
}
const colorMap = {
  info: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
}

function onAction(t: Toast) {
  t.action?.onClick()
  store.dismiss(t.id)
}
</script>

<template>
  <Teleport to="body">
    <div
      aria-live="polite"
      class="fixed z-[60] bottom-4 right-4 flex flex-col gap-2 max-w-[calc(100vw-2rem)] w-[360px]"
    >
      <TransitionGroup name="toast">
        <div
          v-for="t in toasts"
          :key="t.id"
          class="relative flex items-start gap-3 p-3.5 rounded-xl bg-surface border border-border/70 shadow-pop pointer-events-auto"
        >
          <component :is="iconMap[t.variant]" class="w-4 h-4 mt-0.5 shrink-0" :class="colorMap[t.variant]" :stroke-width="2" />
          <div class="flex-1 min-w-0 space-y-0.5">
            <p class="text-sm font-medium text-text leading-5">{{ t.title }}</p>
            <p v-if="t.description" class="text-xs text-text-dim leading-relaxed break-words">
              {{ t.description }}
            </p>
          </div>
          <button
            v-if="t.action"
            type="button"
            class="shrink-0 text-xs font-semibold text-accent hover:underline focus-visible:ring-2 focus-visible:ring-accent/40 rounded px-1"
            @click="onAction(t)"
          >
            {{ t.action.label }}
          </button>
          <button
            type="button"
            class="shrink-0 text-text-dim hover:text-text p-0.5 rounded focus-visible:ring-2 focus-visible:ring-accent/40"
            aria-label="关闭"
            @click="store.dismiss(t.id)"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
