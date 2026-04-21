<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Zap, Circle } from 'lucide-vue-next'
import type { TaskUrgency } from '@/types'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { useToast } from '@/composables/useToast'
import Modal from '@/components/common/Modal.vue'
import Button from '@/components/common/Button.vue'

const props = defineProps<{ modelValue: boolean; defaultProjectId?: string }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()

const projects = useProjectsStore()
const tasksStore = useTasksStore()
const toast = useToast()

const title = ref('')
const prompt = ref('')
const projectId = ref<string>('')
const urgency = ref<TaskUrgency>('normal')

const canSubmit = computed(() => title.value.trim() && prompt.value.trim() && projectId.value)

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      title.value = ''
      prompt.value = ''
      projectId.value = props.defaultProjectId ?? projects.active[0]?.id ?? ''
      urgency.value = 'normal'
    }
  },
)

async function submit() {
  if (!canSubmit.value) return
  try {
    const created = await tasksStore.createTask({
      title: title.value.trim(),
      prompt: prompt.value.trim(),
      projectId: projectId.value,
      urgency: urgency.value,
    })
    toast.success('任务已入队', {
      description: `#${created.id.slice(-6)} · ${projects.byId(projectId.value)?.name ?? ''}`,
    })
    emit('update:modelValue', false)
  } catch (err) {
    toast.danger('创建失败', { description: String(err) })
  }
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    size="lg"
    title="新建任务"
    description="任务将进入对应项目的 pending 队列,紧急任务会插队不中断当前执行"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <form class="space-y-4" @submit.prevent="submit">
      <div class="space-y-1.5">
        <label for="task-title" class="block text-xs font-medium text-text-dim">标题</label>
        <input
          id="task-title"
          v-model="title"
          type="text"
          placeholder="一句话描述任务,比如 给登录页加忘记密码"
          maxlength="60"
          class="w-full h-10 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm text-text placeholder-text-dim/60 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
        />
      </div>

      <div class="space-y-1.5">
        <label for="task-prompt" class="block text-xs font-medium text-text-dim">
          发给 Claude 的指令
        </label>
        <textarea
          id="task-prompt"
          v-model="prompt"
          rows="5"
          placeholder="详细描述你想让 Claude 做什么。越具体越好。"
          class="w-full px-3 py-2.5 rounded-lg bg-surface-2/40 border border-border/50 text-sm text-text placeholder-text-dim/60 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition font-mono leading-relaxed resize-none"
        />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="space-y-1.5">
          <label for="task-project" class="block text-xs font-medium text-text-dim">项目</label>
          <select
            id="task-project"
            v-model="projectId"
            class="w-full h-10 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm text-text focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
          >
            <option v-for="p in projects.active" :key="p.id" :value="p.id">
              {{ p.name }}
            </option>
          </select>
        </div>

        <div class="space-y-1.5">
          <span class="block text-xs font-medium text-text-dim">紧急度</span>
          <div class="flex gap-2">
            <button
              type="button"
              class="flex-1 h-10 px-3 rounded-lg border text-sm font-medium transition-all duration-150 flex items-center justify-center gap-1.5"
              :class="
                urgency === 'normal'
                  ? 'bg-surface-2 text-text border-border'
                  : 'bg-surface-2/30 text-text-dim border-border/40 hover:border-border'
              "
              @click="urgency = 'normal'"
            >
              <Circle class="w-3.5 h-3.5" />
              常规
            </button>
            <button
              type="button"
              class="flex-1 h-10 px-3 rounded-lg border text-sm font-medium transition-all duration-150 flex items-center justify-center gap-1.5"
              :class="
                urgency === 'urgent'
                  ? 'bg-danger/10 text-danger border-danger/40'
                  : 'bg-surface-2/30 text-text-dim border-border/40 hover:border-danger/30'
              "
              @click="urgency = 'urgent'"
            >
              <Zap class="w-3.5 h-3.5" />
              紧急
            </button>
          </div>
        </div>
      </div>
    </form>

    <template #footer>
      <Button variant="ghost" @click="emit('update:modelValue', false)">取消</Button>
      <Button :disabled="!canSubmit" @click="submit">
        <template #prefix><Zap class="w-3.5 h-3.5" /></template>
        创建任务
      </Button>
    </template>
  </Modal>
</template>
