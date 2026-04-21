<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()
</script>

<template>
  <main class="min-h-screen flex items-center justify-center bg-bg text-text font-sans p-6">
    <div class="max-w-md text-center space-y-4">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/10 text-accent text-xs font-medium">
        <span class="w-1.5 h-1.5 rounded-full bg-accent animate-pulse-dot"></span>
        cc-station · UI prototype
      </div>
      <h1 class="text-3xl font-semibold tracking-tight">
        Hello, <span class="text-accent">{{ String(route.name ?? 'unknown') }}</span>
      </h1>
      <p class="text-text-dim text-sm">
        路由 <code class="px-1.5 py-0.5 rounded bg-surface text-text font-mono text-xs">{{ route.path }}</code>
        的视图尚未实现。后续阶段会替换此占位符。
      </p>
    </div>
  </main>
</template>
