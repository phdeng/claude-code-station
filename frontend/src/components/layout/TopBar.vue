<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Menu, Search, Plus, Bell, PanelLeftClose, PanelLeft } from 'lucide-vue-next'
import IconButton from '@/components/common/IconButton.vue'
import Tooltip from '@/components/common/Tooltip.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import Button from '@/components/common/Button.vue'

defineProps<{ sidebarCollapsed: boolean; isMobile: boolean }>()
defineEmits<{ toggleSidebar: []; openMobileNav: []; openSearch: []; quickAction: [] }>()

const route = useRoute()

const titleMap: Record<string, string> = {
  dashboard: '仪表盘',
  'tasks-board': '任务看板',
  'task-detail': '任务详情',
  projects: '项目',
  'project-detail': '项目详情',
  emails: '邮件',
  'email-detail': '邮件详情',
  'email-compose': '撰写邮件',
  settings: '设置',
  'audit-log': '审计日志',
  'dev-components': '组件库',
}

const title = computed(() => titleMap[String(route.name ?? '')] ?? 'cc-station')
</script>

<template>
  <header
    class="h-14 shrink-0 flex items-center justify-between gap-3 px-4 border-b border-border/60 bg-bg/80 backdrop-blur-md"
  >
    <div class="flex items-center gap-1 min-w-0">
      <IconButton
        v-if="isMobile"
        size="sm"
        aria-label="打开菜单"
        @click="$emit('openMobileNav')"
      >
        <Menu class="w-4 h-4" />
      </IconButton>
      <Tooltip v-else :text="sidebarCollapsed ? '展开侧栏' : '收起侧栏'" side="bottom">
        <IconButton
          size="sm"
          :aria-label="sidebarCollapsed ? '展开侧栏' : '收起侧栏'"
          @click="$emit('toggleSidebar')"
        >
          <PanelLeft v-if="sidebarCollapsed" class="w-4 h-4" />
          <PanelLeftClose v-else class="w-4 h-4" />
        </IconButton>
      </Tooltip>
      <div class="w-px h-5 bg-border/70 mx-1 hidden sm:block" />
      <h1 class="text-sm font-semibold text-text tracking-tight truncate">{{ title }}</h1>
    </div>

    <div class="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        class="hidden md:inline-flex !text-text-dim !px-2 !gap-2 !h-8 w-56 !justify-start bg-surface-2/40 hover:bg-surface-2/60 border border-border/40"
        @click="$emit('openSearch')"
      >
        <Search class="w-3.5 h-3.5" />
        <span class="text-xs">搜索任务…</span>
        <span class="ml-auto px-1.5 py-0.5 rounded bg-surface text-[10px] text-text-dim font-mono">⌘K</span>
      </Button>
      <Tooltip text="搜索" side="bottom">
        <IconButton size="sm" class="md:hidden" aria-label="搜索" @click="$emit('openSearch')">
          <Search class="w-4 h-4" />
        </IconButton>
      </Tooltip>
      <Tooltip text="新建任务" side="bottom">
        <IconButton size="sm" variant="primary" aria-label="新建任务" @click="$emit('quickAction')">
          <Plus class="w-4 h-4" />
        </IconButton>
      </Tooltip>
      <Tooltip text="通知" side="bottom">
        <IconButton size="sm" aria-label="通知">
          <Bell class="w-4 h-4" />
        </IconButton>
      </Tooltip>
      <ThemeToggle />
    </div>
  </header>
</template>
