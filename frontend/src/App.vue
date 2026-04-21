<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppShell from '@/components/layout/AppShell.vue'
import ToastStack from '@/components/common/ToastStack.vue'
import HotkeyCheatsheet from '@/components/common/HotkeyCheatsheet.vue'
import { useToast } from '@/composables/useToast'
import { useHotkey } from '@/composables/useHotkey'
import { api } from '@/api/client'
import { bootstrapStation } from '@/composables/useStationBootstrap'

const route = useRoute()
const router = useRouter()
const isBlankLayout = computed(() => route.meta.layout === 'blank')

const toast = useToast()
const cheatsheetOpen = ref(false)

onMounted(async () => {
  // 检查登录状态 —— 带 session 刷新进来时,这里触发 bootstrap
  try {
    const me = await api.get<{ authenticated: boolean }>('/auth/me', { skipAuthRedirect: true })
    if (!me.authenticated && route.path !== '/login') {
      router.push('/login')
      return
    }
    if (me.authenticated) await bootstrapStation()
  } catch (err) {
    console.warn('auth check failed', err)
  }
})

useHotkey({
  gd: () => router.push({ name: 'dashboard' }),
  gt: () => router.push({ name: 'tasks-board' }),
  gp: () => router.push({ name: 'projects' }),
  ge: () => router.push({ name: 'emails' }),
  gs: () => router.push({ name: 'settings' }),
  '?': () => (cheatsheetOpen.value = true),
  c: () => {
    if (route.name !== 'tasks-board') {
      router.push({ name: 'tasks-board' })
    }
  },
  '/': () => toast.info('搜索即将上线', { description: '⌘K 命令面板在后续迭代实现' }),
})

function onQuickAction() {
  if (route.name !== 'tasks-board' && route.name !== 'task-detail') {
    router.push({ name: 'tasks-board' })
  }
}
function onSearch() {
  toast.info('搜索即将上线')
}
</script>

<template>
  <template v-if="isBlankLayout">
    <RouterView />
  </template>
  <AppShell v-else @open-search="onSearch" @quick-action="onQuickAction">
    <RouterView />
  </AppShell>
  <ToastStack />
  <HotkeyCheatsheet v-model="cheatsheetOpen" />
</template>
