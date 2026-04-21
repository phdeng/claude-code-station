<script setup lang="ts">
import type { Component } from 'vue'

withDefaults(
  defineProps<{
    icon?: Component
    title: string
    description?: string
    compact?: boolean
  }>(),
  {
    compact: false,
  },
)
</script>

<template>
  <div
    class="flex flex-col items-center justify-center text-center"
    :class="compact ? 'py-8 gap-3' : 'py-16 gap-4'"
  >
    <div
      v-if="icon"
      class="relative flex items-center justify-center"
      :class="compact ? 'w-14 h-14' : 'w-20 h-20'"
    >
      <div class="absolute inset-0 rounded-full bg-gradient-to-br from-accent/20 to-accent/5 blur-xl" />
      <div
        class="relative flex items-center justify-center rounded-2xl bg-surface-2/60 border border-border/40"
        :class="compact ? 'w-12 h-12' : 'w-16 h-16'"
      >
        <component
          :is="icon"
          class="text-text-dim"
          :class="compact ? 'w-6 h-6' : 'w-8 h-8'"
          :stroke-width="1.5"
        />
      </div>
    </div>
    <div class="space-y-1 max-w-xs">
      <h3
        class="font-semibold text-text tracking-tight"
        :class="compact ? 'text-sm' : 'text-base'"
      >
        {{ title }}
      </h3>
      <p v-if="description" class="text-xs text-text-dim leading-relaxed">
        {{ description }}
      </p>
    </div>
    <div v-if="$slots.action" class="mt-1">
      <slot name="action" />
    </div>
  </div>
</template>
