<script setup lang="ts">
import {
  LayoutDashboard,
  KanbanSquare,
  FolderKanban,
  Mail,
  MessageCircle,
  Settings,
  Sparkles,
  Component,
} from 'lucide-vue-next'
import { RouterLink, useRoute } from 'vue-router'
import { computed } from 'vue'

const props = withDefaults(defineProps<{ collapsed?: boolean }>(), { collapsed: false })

const route = useRoute()

const navSections = [
  {
    label: '主要',
    items: [
      { name: 'dashboard', label: '仪表盘', icon: LayoutDashboard, path: '/dashboard' },
      { name: 'tasks-board', label: '任务看板', icon: KanbanSquare, path: '/tasks' },
      { name: 'projects', label: '项目', icon: FolderKanban, path: '/projects' },
      { name: 'emails', label: '邮件', icon: Mail, path: '/emails' },
      { name: 'wechat', label: '微信', icon: MessageCircle, path: '/wechat' },
    ],
  },
  {
    label: '系统',
    items: [
      { name: 'settings', label: '设置', icon: Settings, path: '/settings' },
      { name: 'dev-components', label: '组件库', icon: Component, path: '/dev/components' },
    ],
  },
]

const activePrefix = computed(() => route.path.split('/').slice(0, 2).join('/'))

function isActive(path: string) {
  return activePrefix.value === path || route.path === path
}
</script>

<template>
  <aside
    class="h-full flex flex-col bg-surface/40 border-r border-border/60 transition-[width] duration-200 ease-out"
    :class="collapsed ? 'w-[64px]' : 'w-[240px]'"
  >
    <!-- Brand -->
    <div class="h-14 flex items-center px-4 shrink-0">
      <div class="flex items-center gap-2.5">
        <div
          class="w-8 h-8 rounded-lg bg-gradient-to-br from-accent to-accent/60 flex items-center justify-center shadow-sm shrink-0"
        >
          <Sparkles class="w-4 h-4 text-white" :stroke-width="2.5" />
        </div>
        <div v-if="!collapsed" class="min-w-0 overflow-hidden">
          <p class="text-sm font-semibold text-text tracking-tight leading-none">Station</p>
          <p class="text-[10px] text-text-dim mt-0.5 leading-none">Claude Code</p>
        </div>
      </div>
    </div>

    <!-- Nav -->
    <nav class="flex-1 overflow-y-auto px-2 py-2 space-y-4">
      <div v-for="section in navSections" :key="section.label">
        <p
          v-if="!collapsed"
          class="px-3 text-[10px] uppercase tracking-wider text-text-dim/70 font-semibold mb-1"
        >
          {{ section.label }}
        </p>
        <ul class="space-y-0.5">
          <li v-for="item in section.items" :key="item.name">
            <RouterLink
              :to="item.path"
              class="group flex items-center gap-2.5 h-9 rounded-lg text-sm transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent/40"
              :class="[
                isActive(item.path)
                  ? 'bg-accent/10 text-accent font-medium'
                  : 'text-text-dim hover:text-text hover:bg-surface-2/60',
                collapsed ? 'justify-center px-0' : 'px-3',
              ]"
              :aria-current="isActive(item.path) ? 'page' : undefined"
            >
              <component :is="item.icon" class="w-4 h-4 shrink-0" :stroke-width="2" />
              <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
            </RouterLink>
          </li>
        </ul>
      </div>
    </nav>

    <!-- Footer -->
    <div
      v-if="!collapsed"
      class="p-3 mx-2 mb-2 rounded-lg bg-gradient-to-br from-surface-2/50 to-surface-2/20 border border-border/40"
    >
      <p class="text-[10px] font-semibold text-text-dim uppercase tracking-wider">Prototype</p>
      <p class="mt-1 text-xs text-text-dim leading-relaxed">
        localStorage 存储;<br />后端接入中
      </p>
    </div>
    <div v-else class="p-2 flex justify-center">
      <div class="w-2 h-2 rounded-full bg-warning/70 animate-pulse-dot" />
    </div>
  </aside>
</template>
