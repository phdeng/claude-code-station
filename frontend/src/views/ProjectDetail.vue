<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import {
  ArrowLeft,
  FolderOpen,
  Power,
  Puzzle,
  CheckCircle2,
  Circle,
  FileCode,
  Zap,
} from 'lucide-vue-next'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { useToast } from '@/composables/useToast'
import { formatRelative, formatDate } from '@/utils/format'
import { presetProjectColor } from '@/utils/colors'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import SegmentedControl from '@/components/common/SegmentedControl.vue'

const route = useRoute()
const projects = useProjectsStore()
const tasks = useTasksStore()
const toast = useToast()

const projectId = computed(() => String(route.params.id ?? ''))
const project = computed(() => projects.byId(projectId.value))
const projectTasks = computed(() => tasks.byProjectId(projectId.value))

const tab = ref<'tasks' | 'sessions' | 'integration'>('tasks')
const accent = computed(() =>
  project.value ? presetProjectColor(project.value.id) : '#3b82f6',
)

function toggleIntegration() {
  if (!project.value) return
  projects.toggleIntegration(project.value.id)
  toast.success(project.value.integrationEnabled ? '集成已启用' : '集成已禁用', {
    description: project.value.name,
  })
}
</script>

<template>
  <div v-if="project" class="p-4 md:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-6">
    <!-- Breadcrumb -->
    <RouterLink
      :to="{ name: 'projects' }"
      class="inline-flex items-center gap-1.5 text-xs text-text-dim hover:text-text"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      返回项目列表
    </RouterLink>

    <!-- Header -->
    <header class="flex items-start gap-4">
      <div
        class="w-12 h-12 rounded-2xl flex items-center justify-center"
        :style="{ backgroundColor: `color-mix(in srgb, ${accent} 20%, transparent)` }"
      >
        <FolderOpen class="w-5 h-5" :style="{ color: accent }" />
      </div>
      <div class="flex-1 min-w-0 space-y-1">
        <h1 class="text-2xl font-semibold text-text tracking-tight">{{ project.name }}</h1>
        <p class="text-xs text-text-dim font-mono break-all">{{ project.path }}</p>
        <div class="flex items-center gap-1.5 flex-wrap pt-1">
          <Badge variant="success" dot>{{ project.status }}</Badge>
          <Badge v-if="project.integrationEnabled" variant="accent">集成 v{{ project.integrationVersion }}</Badge>
          <Badge v-else variant="default">集成未启用</Badge>
          <Badge
            v-for="tag in project.tags"
            :key="tag"
            variant="default"
          >
            #{{ tag }}
          </Badge>
        </div>
      </div>
      <Button variant="secondary" @click="toggleIntegration">
        <template #prefix><Power class="w-3.5 h-3.5" /></template>
        {{ project.integrationEnabled ? '禁用集成' : '启用集成' }}
      </Button>
    </header>

    <!-- Tabs -->
    <SegmentedControl
      v-model="tab"
      :options="[
        { value: 'tasks', label: '任务', count: projectTasks.length },
        { value: 'sessions', label: 'Sessions', count: project.sessionCount },
        { value: 'integration', label: '集成' },
      ]"
    />

    <!-- Tasks tab -->
    <section v-if="tab === 'tasks'" class="space-y-3">
      <div v-if="!projectTasks.length" class="p-8 text-center text-sm text-text-dim">
        暂无任务
      </div>
      <RouterLink
        v-for="t in projectTasks"
        :key="t.id"
        :to="{ name: 'task-detail', params: { id: t.id } }"
        class="block p-3 bg-surface/40 border border-border/50 rounded-lg hover:border-accent/40 hover:bg-surface/60 transition"
      >
        <div class="flex items-center gap-3">
          <Badge
            :variant="
              t.status === 'done'
                ? 'success'
                : t.status === 'running'
                ? 'warning'
                : t.status === 'failed'
                ? 'danger'
                : 'accent'
            "
            dot
          >
            {{ t.status }}
          </Badge>
          <p class="flex-1 min-w-0 text-sm text-text truncate">{{ t.title }}</p>
          <Badge v-if="t.urgency === 'urgent'" variant="urgent">紧急</Badge>
          <span class="text-[10.5px] text-text-dim tabular-nums">{{ formatRelative(t.createdAt) }}</span>
        </div>
      </RouterLink>
    </section>

    <!-- Sessions tab -->
    <section
      v-if="tab === 'sessions'"
      class="p-8 bg-surface/40 border border-border/50 rounded-xl text-center"
    >
      <p class="text-sm text-text-dim">
        {{ project.sessionCount }} 个 Claude Code session 文件
      </p>
      <p class="text-[11px] text-text-dim/70 mt-2">
        backend 接入后会显示 session 列表与 transcript 预览
      </p>
    </section>

    <!-- Integration tab -->
    <section v-if="tab === 'integration'" class="space-y-4">
      <div class="p-4 bg-surface/40 border border-border/50 rounded-xl space-y-3">
        <h3 class="text-sm font-semibold text-text flex items-center gap-2">
          <Puzzle class="w-4 h-4" />
          Station 管理的资源
        </h3>
        <ul class="space-y-2 text-sm">
          <li class="flex items-start gap-3">
            <CheckCircle2 v-if="project.integrationEnabled" class="w-4 h-4 text-success mt-0.5 shrink-0" />
            <Circle v-else class="w-4 h-4 text-text-dim/40 mt-0.5 shrink-0" />
            <div class="flex-1">
              <p class="text-text">Stop Hook <code class="font-mono text-[11px] text-text-dim">~/.claude/settings.json</code></p>
              <p class="text-[11px] text-text-dim">全局配置,所有项目共用</p>
            </div>
          </li>
          <li class="flex items-start gap-3">
            <CheckCircle2 v-if="project.integrationEnabled" class="w-4 h-4 text-success mt-0.5 shrink-0" />
            <Circle v-else class="w-4 h-4 text-text-dim/40 mt-0.5 shrink-0" />
            <div class="flex-1">
              <p class="text-text">Playwright MCP <code class="font-mono text-[11px] text-text-dim">.mcp.json</code></p>
              <p class="text-[11px] text-text-dim">项目级,用于 Claude 截图</p>
            </div>
          </li>
          <li class="flex items-start gap-3">
            <CheckCircle2 v-if="project.integrationEnabled" class="w-4 h-4 text-success mt-0.5 shrink-0" />
            <Circle v-else class="w-4 h-4 text-text-dim/40 mt-0.5 shrink-0" />
            <div class="flex-1">
              <p class="text-text">web-preview-reporter Skill <code class="font-mono text-[11px] text-text-dim">.claude/skills/</code></p>
              <p class="text-[11px] text-text-dim">控制 Claude 何时截图</p>
            </div>
          </li>
          <li class="flex items-start gap-3">
            <CheckCircle2 v-if="project.integrationEnabled" class="w-4 h-4 text-success mt-0.5 shrink-0" />
            <Circle v-else class="w-4 h-4 text-text-dim/40 mt-0.5 shrink-0" />
            <div class="flex-1">
              <p class="text-text">station-collaborator Skill</p>
              <p class="text-[11px] text-text-dim">教 Claude 任务协作规范</p>
            </div>
          </li>
        </ul>
      </div>

      <div v-if="project.integrationEnabled" class="p-4 bg-success/5 border border-success/20 rounded-xl flex items-center gap-3">
        <Zap class="w-4 h-4 text-success shrink-0" />
        <div class="flex-1 text-xs">
          <p class="text-text font-medium">集成状态正常</p>
          <p class="text-text-dim mt-0.5">
            安装于 {{ formatDate(project.integrationInstalledAt) }} · 版本 {{ project.integrationVersion }}
          </p>
        </div>
      </div>

      <div class="p-4 bg-surface/40 border border-border/50 rounded-xl space-y-2">
        <h3 class="text-sm font-semibold text-text flex items-center gap-2">
          <FileCode class="w-4 h-4" />
          受管文件 checksum
        </h3>
        <p class="text-[11px] text-text-dim">
          Station 通过 <code class="font-mono">_station_managed</code> 标记识别自己装的配置。冲突检测会在这里提示。
        </p>
      </div>
    </section>
  </div>
  <div v-else class="p-8 text-center text-sm text-text-dim">项目不存在</div>
</template>
