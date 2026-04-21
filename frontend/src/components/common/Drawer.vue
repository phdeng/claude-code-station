<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onKeyStroke } from '@vueuse/core'
import { X } from 'lucide-vue-next'
import IconButton from './IconButton.vue'

type Side = 'right' | 'left'
type Width = 'sm' | 'md' | 'lg' | 'xl'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    title?: string
    side?: Side
    width?: Width
    closeOnBackdrop?: boolean
    closeOnEsc?: boolean
  }>(),
  {
    side: 'right',
    width: 'md',
    closeOnBackdrop: true,
    closeOnEsc: true,
  },
)

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const panelRef = ref<HTMLElement>()

watch(
  () => props.modelValue,
  async (open) => {
    if (open) {
      await nextTick()
      const focusable = panelRef.value?.querySelector<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )
      focusable?.focus()
    }
  },
)

function close() {
  emit('update:modelValue', false)
  emit('close')
}

onKeyStroke('Escape', () => {
  if (props.modelValue && props.closeOnEsc) close()
})

const widthClass = computed(() => {
  const map: Record<Width, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
  }
  return map[props.width]
})

const sidePos = computed(() =>
  props.side === 'right' ? 'right-0 top-0 bottom-0' : 'left-0 top-0 bottom-0',
)
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-overlay">
      <div
        v-if="modelValue"
        class="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]"
        @click="closeOnBackdrop && close()"
      />
    </Transition>
    <Transition name="drawer">
      <aside
        v-if="modelValue"
        ref="panelRef"
        role="dialog"
        aria-modal="true"
        class="fixed z-50 w-full bg-surface border-l border-border/60 shadow-pop flex flex-col"
        :class="[sidePos, widthClass]"
        @click.stop
      >
        <header
          v-if="title || $slots.header"
          class="flex items-center justify-between px-5 py-4 border-b border-border/60 gap-3"
        >
          <div v-if="title" class="min-w-0 flex-1">
            <h2 class="text-base font-semibold text-text tracking-tight truncate">
              {{ title }}
            </h2>
          </div>
          <slot name="header" />
          <IconButton size="sm" aria-label="关闭" @click="close">
            <X class="w-4 h-4" />
          </IconButton>
        </header>
        <div class="flex-1 overflow-y-auto p-5">
          <slot />
        </div>
        <footer
          v-if="$slots.footer"
          class="px-5 py-3 border-t border-border/60 flex items-center justify-end gap-2"
        >
          <slot name="footer" />
        </footer>
      </aside>
    </Transition>
  </Teleport>
</template>
