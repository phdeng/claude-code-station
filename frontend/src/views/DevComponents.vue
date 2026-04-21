<script setup lang="ts">
import { ref } from 'vue'
import { Inbox, Trash2, Download, Rocket, PlayCircle, CheckCircle2, AlertTriangle } from 'lucide-vue-next'
import Button from '@/components/common/Button.vue'
import IconButton from '@/components/common/IconButton.vue'
import Badge from '@/components/common/Badge.vue'
import Modal from '@/components/common/Modal.vue'
import Drawer from '@/components/common/Drawer.vue'
import Tooltip from '@/components/common/Tooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SegmentedControl from '@/components/common/SegmentedControl.vue'
import { useToast } from '@/composables/useToast'

const toast = useToast()
const modalOpen = ref(false)
const drawerOpen = ref(false)
const seg = ref<'pending' | 'running' | 'done'>('pending')
</script>

<template>
  <div class="p-6 md:p-10 max-w-6xl mx-auto space-y-10">
    <header>
      <h1 class="text-2xl font-semibold tracking-tight">组件库</h1>
      <p class="mt-1 text-sm text-text-dim">
        内部展示路由 · 仅开发阶段使用 · 验证 tokens、组件和交互
      </p>
    </header>

    <!-- Buttons -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">Button</h2>
      <div class="flex flex-wrap items-center gap-3">
        <Button variant="primary">主要操作</Button>
        <Button variant="secondary">次要</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">删除</Button>
        <Button disabled>禁用</Button>
        <Button loading>加载中</Button>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <Button size="sm">小</Button>
        <Button size="md">中</Button>
        <Button size="lg">大</Button>
        <Button variant="secondary">
          <template #prefix><Download class="w-3.5 h-3.5" /></template>
          下载
        </Button>
      </div>
    </section>

    <!-- Icon Button -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">IconButton</h2>
      <div class="flex items-center gap-2">
        <IconButton aria-label="发射"><Rocket class="w-4 h-4" /></IconButton>
        <IconButton variant="primary" aria-label="下载"><Download class="w-4 h-4" /></IconButton>
        <IconButton variant="danger" aria-label="删除"><Trash2 class="w-4 h-4" /></IconButton>
        <Tooltip text="顶部提示,hover 400ms 显示"><IconButton aria-label="信息"><AlertTriangle class="w-4 h-4" /></IconButton></Tooltip>
      </div>
    </section>

    <!-- Badge -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">Badge</h2>
      <div class="flex flex-wrap items-center gap-3">
        <Badge>默认</Badge>
        <Badge variant="accent">强调</Badge>
        <Badge variant="success" dot>已完成</Badge>
        <Badge variant="warning" dot>警告</Badge>
        <Badge variant="danger">失败</Badge>
        <Badge variant="urgent">紧急</Badge>
      </div>
    </section>

    <!-- SegmentedControl -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">SegmentedControl</h2>
      <SegmentedControl
        v-model="seg"
        :options="[
          { value: 'pending', label: '待办', count: 12 },
          { value: 'running', label: '执行中', count: 2 },
          { value: 'done', label: '完成', count: 48 },
        ]"
      />
      <p class="text-xs text-text-dim">当前选中: <code class="font-mono">{{ seg }}</code></p>
    </section>

    <!-- Modal + Drawer -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">Modal · Drawer</h2>
      <div class="flex items-center gap-3">
        <Button variant="secondary" @click="modalOpen = true">打开 Modal</Button>
        <Button variant="secondary" @click="drawerOpen = true">打开 Drawer</Button>
      </div>
    </section>

    <!-- Toast -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">Toast</h2>
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" @click="toast.info('任务已入队', { description: '#42 · my-app' })">info</Button>
        <Button variant="secondary" size="sm" @click="toast.success('任务已完成', { description: '耗时 3m 12s' })">success</Button>
        <Button variant="secondary" size="sm" @click="toast.warning('Worker 繁忙', { description: '4 项目并发已达上限' })">warning</Button>
        <Button variant="secondary" size="sm" @click="toast.danger('任务失败', { description: 'exit code 1' })">danger</Button>
        <Button
          variant="secondary"
          size="sm"
          @click="
            toast.info('已删除', {
              description: '#38 修复支付 bug',
              duration: 6000,
              action: { label: '撤销', onClick: () => toast.success('已撤销删除') },
            })
          "
        >
          含撤销
        </Button>
      </div>
    </section>

    <!-- Empty State -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">EmptyState</h2>
      <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div class="bg-surface/40 border border-border/50 rounded-xl">
          <EmptyState :icon="Inbox" title="暂无待办" description="所有任务都完成啦 ✨" compact />
        </div>
        <div class="bg-surface/40 border border-border/50 rounded-xl">
          <EmptyState :icon="PlayCircle" title="没有执行中" description="创建任务让 Worker 开工" compact />
        </div>
        <div class="bg-surface/40 border border-border/50 rounded-xl">
          <EmptyState :icon="CheckCircle2" title="还没完成项" description="完成的任务会在这里归档" compact />
        </div>
        <div class="bg-surface/40 border border-border/50 rounded-xl">
          <EmptyState :icon="AlertTriangle" title="没有失败任务" description="一切正常 🌈" compact />
        </div>
      </div>
    </section>

    <!-- Color tokens -->
    <section class="space-y-4">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-text-dim">Tokens</h2>
      <div class="grid grid-cols-4 md:grid-cols-8 gap-2">
        <div v-for="t in ['bg', 'surface', 'surface-2', 'text', 'text-dim', 'accent', 'success', 'warning', 'danger', 'border']" :key="t"
          class="p-3 rounded-lg border border-border/50 flex flex-col items-center gap-1">
          <div class="w-8 h-8 rounded-md border border-border/50" :class="`bg-${t}`" />
          <p class="text-[10px] text-text-dim font-mono">{{ t }}</p>
        </div>
      </div>
    </section>
  </div>

  <Modal v-model="modalOpen" title="示例 Modal" description="验证 focus trap + Esc + 背景关闭">
    <div class="space-y-3 text-sm text-text-dim">
      <p>这是一个受控 Modal。点击背景或按 Esc 可关闭。Tab 聚焦会在内部循环。</p>
      <input class="w-full h-9 px-3 rounded-lg bg-surface-2/40 border border-border/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" placeholder="试试这个输入框的焦点"/>
    </div>
    <template #footer>
      <Button variant="ghost" @click="modalOpen = false">取消</Button>
      <Button @click="modalOpen = false">确认</Button>
    </template>
  </Modal>

  <Drawer v-model="drawerOpen" title="示例 Drawer" width="md">
    <div class="space-y-4 text-sm text-text-dim">
      <p>右侧抽屉,用于任务筛选、批量操作等场景。</p>
      <ul class="list-disc pl-5 space-y-1">
        <li>Esc 关闭</li>
        <li>背景点击关闭</li>
        <li>focus trap</li>
      </ul>
    </div>
    <template #footer>
      <Button variant="ghost" @click="drawerOpen = false">取消</Button>
      <Button @click="drawerOpen = false">应用</Button>
    </template>
  </Drawer>
</template>
