<script setup lang="ts">
import { ref } from 'vue'
import { useStorage } from '@vueuse/core'
import { useBreakpoint } from '@/composables/useBreakpoint'
import Sidebar from './Sidebar.vue'
import TopBar from './TopBar.vue'
import MobileDrawer from './MobileDrawer.vue'

const { isLg } = useBreakpoint()
const sidebarCollapsed = useStorage<boolean>('cc-station:v1:sidebar-collapsed', false)
const mobileNavOpen = ref(false)

defineEmits<{ openSearch: []; quickAction: [] }>()

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
}
</script>

<template>
  <div class="h-screen flex flex-col bg-bg font-sans">
    <div class="flex flex-1 min-h-0">
      <!-- 桌面侧栏 -->
      <div v-if="isLg" class="shrink-0">
        <Sidebar :collapsed="sidebarCollapsed" />
      </div>
      <!-- 移动抽屉 -->
      <MobileDrawer v-model="mobileNavOpen" />

      <!-- 主区 -->
      <div class="flex-1 flex flex-col min-w-0">
        <TopBar
          :sidebar-collapsed="sidebarCollapsed"
          :is-mobile="!isLg"
          @toggle-sidebar="toggleSidebar"
          @open-mobile-nav="mobileNavOpen = true"
          @open-search="$emit('openSearch')"
          @quick-action="$emit('quickAction')"
        />
        <main class="flex-1 overflow-y-auto">
          <slot />
        </main>
      </div>
    </div>
  </div>
</template>
