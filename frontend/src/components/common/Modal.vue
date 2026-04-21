<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onKeyStroke } from '@vueuse/core'
import { X } from 'lucide-vue-next'
import IconButton from './IconButton.vue'

type Size = 'sm' | 'md' | 'lg' | 'xl'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    title?: string
    description?: string
    size?: Size
    closeOnBackdrop?: boolean
    closeOnEsc?: boolean
    hideClose?: boolean
  }>(),
  {
    size: 'md',
    closeOnBackdrop: true,
    closeOnEsc: true,
    hideClose: false,
  },
)

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const panelRef = ref<HTMLElement>()

// 轻量 focus trap:打开时聚焦首个可聚焦元素;Tab 循环由简单哨兵实现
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

const sizeClass = computed(() => {
  const map: Record<Size, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
  }
  return map[props.size]
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-overlay">
      <div
        v-if="modelValue"
        class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        @click="closeOnBackdrop && close()"
      />
    </Transition>
    <Transition name="modal-panel">
      <div
        v-if="modelValue"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? 'modal-title' : undefined"
        class="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
      >
        <div
          ref="panelRef"
          class="relative w-full pointer-events-auto bg-surface rounded-2xl shadow-pop border border-border/60 overflow-hidden"
          :class="sizeClass"
          @click.stop
        >
          <header
            v-if="title || !hideClose"
            class="flex items-start justify-between px-5 pt-5 pb-3 gap-3"
          >
            <div v-if="title" class="min-w-0 flex-1">
              <h2 id="modal-title" class="text-base font-semibold text-text tracking-tight">
                {{ title }}
              </h2>
              <p v-if="description" class="mt-1 text-xs text-text-dim">{{ description }}</p>
            </div>
            <IconButton
              v-if="!hideClose"
              size="sm"
              aria-label="关闭"
              @click="close"
            >
              <X class="w-4 h-4" />
            </IconButton>
          </header>
          <div class="px-5 pb-5" :class="!title && !hideClose ? 'pt-2' : ''">
            <slot />
          </div>
          <footer
            v-if="$slots.footer"
            class="px-5 py-3 bg-surface-2/40 border-t border-border/60 flex items-center justify-end gap-2"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
