<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { RefreshCw, FolderOpen, AlertCircle, CheckCircle2, Terminal, Lightbulb } from 'lucide-vue-next'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { formatRelative } from '@/utils/format'
import { presetProjectColor } from '@/utils/colors'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import { useToast } from '@/composables/useToast'

const projects = useProjectsStore()
const tasks = useTasksStore()
const toast = useToast()

const list = computed(() =>
  projects.items.map((p) => ({
    ...p,
    taskCount: tasks.byProjectId(p.id).length,
  })),
)

function rescan() {
  toast.info('项目扫描已触发', {
    description: '扫描 ~/.claude/projects/ 目录(后端接入后生效)',
  })
}
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-6">
    <header class="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <h1 class="text-2xl font-semibold text-text tracking-tight">项目管理</h1>
        <p class="mt-1 text-sm text-text-dim">
          Station 的项目列表完全对齐 Claude Code 的已知目录(严格模式)
        </p>
      </div>
      <Button variant="secondary" @click="rescan">
        <template #prefix><RefreshCw class="w-3.5 h-3.5" /></template>
        立即刷新
      </Button>
    </header>

    <!-- Grid -->
    <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      <RouterLink
        v-for="p in list"
        :key="p.id"
        :to="{ name: 'project-detail', params: { id: p.id } }"
        class="group p-4 bg-surface/40 border border-border/50 rounded-xl hover:border-accent/40 hover:bg-surface/60 hover:-translate-y-0.5 transition-all space-y-3 focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span
              class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              :style="{ backgroundColor: `color-mix(in srgb, ${presetProjectColor(p.id)} 18%, transparent)` }"
            >
              <FolderOpen class="w-4 h-4" :style="{ color: presetProjectColor(p.id) }" />
            </span>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-text truncate">{{ p.name }}</h3>
              <p class="text-[10.5px] text-text-dim font-mono truncate">{{ p.path }}</p>
            </div>
          </div>
          <span
            v-if="p.status === 'active'"
            class="shrink-0 w-2 h-2 rounded-full bg-success"
          />
          <AlertCircle v-else class="w-4 h-4 text-warning shrink-0" />
        </div>
        <p v-if="p.description" class="text-xs text-text-dim line-clamp-2 leading-relaxed">
          {{ p.description }}
        </p>
        <div class="flex items-center gap-1.5 flex-wrap">
          <Badge v-if="p.integrationEnabled" variant="success" dot>集成已启用</Badge>
          <Badge v-else variant="default">集成未启用</Badge>
          <Badge variant="accent">{{ p.taskCount }} 任务</Badge>
          <Badge variant="default">{{ p.sessionCount }} sessions</Badge>
        </div>
        <div class="pt-1 flex items-center justify-between text-[10.5px] text-text-dim">
          <span>
            {{ p.lastClaudeActivityAt ? formatRelative(p.lastClaudeActivityAt) : '未活动' }}
          </span>
          <span class="text-accent opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </div>
      </RouterLink>
    </section>

    <!-- Strict mode hint -->
    <section class="p-5 bg-gradient-to-br from-accent/5 to-accent/[0.02] border border-accent/20 rounded-xl flex gap-4">
      <Lightbulb class="w-5 h-5 text-accent shrink-0 mt-0.5" />
      <div class="space-y-2">
        <h3 class="text-sm font-semibold text-text">添加新项目</h3>
        <p class="text-xs text-text-dim leading-relaxed">
          Station 只管理 Claude Code 已经认识的目录,没有"新建项目"按钮。要让 Station 接管一个新项目,在终端里走一遍流程:
        </p>
        <ol class="space-y-1 text-xs text-text font-mono pl-4 list-decimal">
          <li><Terminal class="w-3 h-3 inline mr-1" />打开终端</li>
          <li>cd /path/to/your/new-project</li>
          <li>claude "你好"(让 Claude Code 登记此目录)</li>
          <li>回到此页点"立即刷新"</li>
        </ol>
        <p class="text-[11px] text-text-dim pt-1">
          <CheckCircle2 class="w-3 h-3 inline text-success mr-1" />
          这样做保证 Station 的项目列表 = Claude 的真实认知,不会出现"Station 管着 Claude 不认识的目录"的矛盾
        </p>
      </div>
    </section>
  </div>
</template>
