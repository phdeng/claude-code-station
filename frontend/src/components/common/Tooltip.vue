<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    text: string
    side?: 'top' | 'bottom' | 'left' | 'right'
    delay?: number
  }>(),
  {
    side: 'top',
    delay: 400,
  },
)

const show = ref(false)
let timer: number | undefined

function onEnter(delay: number) {
  timer = window.setTimeout(() => (show.value = true), delay)
}
function onLeave() {
  if (timer) window.clearTimeout(timer)
  show.value = false
}
</script>

<template>
  <span
    class="relative inline-flex group"
    @mouseenter="onEnter(delay)"
    @mouseleave="onLeave"
    @focusin="onEnter(0)"
    @focusout="onLeave"
  >
    <slot />
    <Transition name="fade">
      <span
        v-if="show"
        class="pointer-events-none absolute z-50 whitespace-nowrap px-2 py-1 rounded-md text-[11px] font-medium bg-slate-950 text-slate-50 shadow-lg border border-slate-800"
        :class="{
          'bottom-full left-1/2 -translate-x-1/2 mb-1.5': side === 'top',
          'top-full left-1/2 -translate-x-1/2 mt-1.5': side === 'bottom',
          'right-full top-1/2 -translate-y-1/2 mr-1.5': side === 'left',
          'left-full top-1/2 -translate-y-1/2 ml-1.5': side === 'right',
        }"
        role="tooltip"
      >
        {{ text }}
      </span>
    </Transition>
  </span>
</template>
