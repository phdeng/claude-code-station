<script setup lang="ts">
import { Moon, Sun } from 'lucide-vue-next'
import { useTheme } from '@/composables/useTheme'
import IconButton from './IconButton.vue'

const { theme, toggle } = useTheme()
</script>

<template>
  <IconButton
    size="sm"
    :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
    @click="toggle"
  >
    <Transition name="fade" mode="out-in">
      <Moon v-if="theme === 'dark'" key="moon" class="w-4 h-4" />
      <Sun v-else key="sun" class="w-4 h-4" />
    </Transition>
  </IconButton>
</template>
