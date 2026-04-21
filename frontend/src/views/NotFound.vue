<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { Compass, Home } from 'lucide-vue-next'
import Button from '@/components/common/Button.vue'
</script>

<template>
  <main class="min-h-[70vh] flex items-center justify-center p-8">
    <div class="text-center space-y-5 max-w-sm">
      <div class="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-accent/20 to-accent/5 flex items-center justify-center">
        <Compass class="w-8 h-8 text-accent" :stroke-width="1.5" />
      </div>
      <div class="space-y-1.5">
        <h1 class="text-3xl font-semibold text-text tracking-tight">404</h1>
        <p class="text-sm text-text-dim">这个页面不存在或已被移除</p>
      </div>
      <RouterLink :to="{ name: 'dashboard' }">
        <Button>
          <template #prefix><Home class="w-3.5 h-3.5" /></template>
          回到仪表盘
        </Button>
      </RouterLink>
    </div>
  </main>
</template>
