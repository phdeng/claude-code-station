<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { ArrowLeft, Send, AlertCircle } from 'lucide-vue-next'
import { useEmailsStore } from '@/stores/emails'
import { useProjectsStore } from '@/stores/projects'
import { useTasksStore } from '@/stores/tasks'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from '@/composables/useToast'
import { ApiError } from '@/api/client'
import Button from '@/components/common/Button.vue'

const router = useRouter()
const emails = useEmailsStore()
const projectsStore = useProjectsStore()
const tasksStore = useTasksStore()
const settings = useSettingsStore()
const toast = useToast()

const projectId = ref<string>('')
const taskId = ref<string>('')
const subject = ref('')
const body = ref('')
const sending = ref(false)
const error = ref<string | null>(null)

const projectTasks = computed(() => (projectId.value ? tasksStore.byProjectId(projectId.value) : []))

watch(projectId, () => {
  // 切项目时清空任务选择 + 自动 prefix 主题
  taskId.value = ''
  subject.value = ''
})

watch(taskId, (id) => {
  if (!id) return
  const t = tasksStore.byId(id)
  if (t && !subject.value) {
    subject.value = `[Task #${t.id.slice(-6)}] ${t.title}`
  }
})

const canSubmit = computed(
  () => projectId.value && taskId.value && subject.value.trim() && body.value.trim() && !sending.value,
)

async function submit() {
  if (!canSubmit.value) return
  sending.value = true
  error.value = null
  try {
    await emails.send({
      projectId: projectId.value,
      taskId: taskId.value,
      subject: subject.value.trim(),
      bodyText: body.value.trim(),
    })
    toast.success('邮件已发送', { description: `发往 ${settings.data.email.user.address}` })
    router.push({ name: 'emails' })
  } catch (err) {
    if (err instanceof ApiError) {
      error.value = `${err.code}:${err.message}`
    } else {
      error.value = String(err)
    }
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-2xl mx-auto space-y-5">
    <RouterLink
      :to="{ name: 'emails' }"
      class="inline-flex items-center gap-1.5 text-xs text-text-dim hover:text-text"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      返回邮件
    </RouterLink>

    <div>
      <h1 class="text-2xl font-semibold text-text tracking-tight">撰写邮件</h1>
      <p class="mt-1 text-sm text-text-dim">
        Station 只发往用户邮箱 <code class="font-mono">{{ settings.data.email.user.address || '(未配置)' }}</code>;
        outbound 强约束要求邮件必须关联一个项目和一个任务
      </p>
    </div>

    <form class="space-y-4" @submit.prevent="submit">
      <div class="space-y-1.5">
        <label class="block text-xs font-medium text-text-dim">项目<span class="text-danger">*</span></label>
        <select
          v-model="projectId"
          class="w-full h-10 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm"
        >
          <option value="" disabled>选择项目…</option>
          <option v-for="p in projectsStore.active" :key="p.id" :value="p.id">
            {{ p.name }}
          </option>
        </select>
      </div>

      <div class="space-y-1.5">
        <label class="block text-xs font-medium text-text-dim">任务<span class="text-danger">*</span></label>
        <select
          v-model="taskId"
          :disabled="!projectId"
          class="w-full h-10 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm disabled:opacity-50"
        >
          <option value="" disabled>{{ projectId ? '选择任务…' : '先选项目' }}</option>
          <option v-for="t in projectTasks" :key="t.id" :value="t.id">
            #{{ t.id.slice(-6) }} · {{ t.title }} · {{ t.status }}
          </option>
        </select>
      </div>

      <div class="space-y-1.5">
        <label class="block text-xs font-medium text-text-dim">主题</label>
        <input
          v-model="subject"
          type="text"
          placeholder="主题"
          class="w-full h-10 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm"
        />
      </div>

      <div class="space-y-1.5">
        <label class="block text-xs font-medium text-text-dim">正文</label>
        <textarea
          v-model="body"
          rows="10"
          placeholder="邮件正文"
          class="w-full px-3 py-2.5 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono leading-relaxed resize-none"
        />
      </div>

      <div
        v-if="error"
        class="flex items-start gap-2 p-2.5 rounded-lg bg-danger/10 border border-danger/30"
      >
        <AlertCircle class="w-4 h-4 text-danger shrink-0 mt-0.5" />
        <p class="text-xs text-danger leading-relaxed">{{ error }}</p>
      </div>

      <div class="flex justify-end gap-2">
        <Button variant="ghost" @click="router.back()">取消</Button>
        <Button type="submit" :loading="sending" :disabled="!canSubmit">
          <template #prefix><Send class="w-3.5 h-3.5" /></template>
          发送
        </Button>
      </div>
    </form>
  </div>
</template>
