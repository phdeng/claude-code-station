<script setup lang="ts">
import Modal from './Modal.vue'

defineProps<{ modelValue: boolean }>()
defineEmits<{ 'update:modelValue': [boolean] }>()

const groups = [
  {
    title: '导航',
    items: [
      { keys: ['g', 'd'], desc: '跳到仪表盘' },
      { keys: ['g', 't'], desc: '跳到任务看板' },
      { keys: ['g', 'p'], desc: '跳到项目' },
      { keys: ['g', 'e'], desc: '跳到邮件' },
      { keys: ['g', 's'], desc: '跳到设置' },
    ],
  },
  {
    title: '操作',
    items: [
      { keys: ['c'], desc: '新建任务' },
      { keys: ['/'], desc: '搜索' },
      { keys: ['?'], desc: '显示此速查表' },
      { keys: ['Esc'], desc: '关闭弹窗' },
    ],
  },
  {
    title: '即将上线',
    items: [
      { keys: ['⌘', 'K'], desc: '命令面板' },
    ],
  },
]
</script>

<template>
  <Modal
    :model-value="modelValue"
    title="快捷键"
    description="全局快捷键(不在输入框时生效)"
    size="md"
    @update:model-value="(v) => $emit('update:modelValue', v)"
  >
    <div class="space-y-5">
      <div v-for="g in groups" :key="g.title" class="space-y-2">
        <h3 class="text-[10.5px] uppercase tracking-wider text-text-dim font-semibold">
          {{ g.title }}
        </h3>
        <ul class="space-y-1.5">
          <li v-for="item in g.items" :key="item.desc" class="flex items-center gap-3">
            <div class="flex items-center gap-1 shrink-0">
              <kbd
                v-for="(k, i) in item.keys"
                :key="k"
                class="px-1.5 py-0.5 bg-surface-2 border border-border/60 rounded text-[10.5px] font-mono text-text min-w-[20px] text-center"
              >
                <template v-if="i > 0">
                  <span class="text-text-dim/50 pr-1">+</span>
                </template>
                {{ k }}
              </kbd>
            </div>
            <span class="text-xs text-text-dim">{{ item.desc }}</span>
          </li>
        </ul>
      </div>
    </div>
  </Modal>
</template>
