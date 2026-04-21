<script setup lang="ts">
import { watch } from 'vue'
import { useRoute } from 'vue-router'
import { onKeyStroke } from '@vueuse/core'
import Sidebar from './Sidebar.vue'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()

const route = useRoute()
watch(() => route.fullPath, () => emit('update:modelValue', false))

function close() {
  emit('update:modelValue', false)
}

onKeyStroke('Escape', () => {
  if (props.modelValue) close()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-overlay">
      <div v-if="modelValue" class="fixed inset-0 z-40 bg-black/50" @click="close" />
    </Transition>
    <Transition name="drawer" :css="true">
      <div
        v-if="modelValue"
        class="fixed inset-y-0 left-0 z-50 w-[260px] max-w-[85vw] bg-bg shadow-pop"
        style="transform-origin: left center"
      >
        <Sidebar />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* 抽屉从左侧滑入 */
.drawer-enter-active,
.drawer-leave-active {
  transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1);
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(-100%);
}
</style>
