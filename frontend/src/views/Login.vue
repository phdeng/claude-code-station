<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Sparkles, Lock, Eye, EyeOff, AlertCircle } from 'lucide-vue-next'
import Button from '@/components/common/Button.vue'
import { useToast } from '@/composables/useToast'
import { api, ApiError } from '@/api/client'
import { bootstrapStation } from '@/composables/useStationBootstrap'

const router = useRouter()
const toast = useToast()

const password = ref('')
const showPwd = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)

async function submit() {
  if (!password.value) return
  loading.value = true
  error.value = null
  try {
    await api.post<{ expiresAt: number }>('/auth/login', { password: password.value }, { skipAuthRedirect: true })
    toast.success('登录成功', { description: '欢迎回来 👋' })
    // 登录成功后显式加载 store + 订阅 WS(App.vue 的 onMounted 只在首次 mount 时跑一次,
    // 子路由跳转不会触发,所以必须在这里主动 bootstrap)
    await bootstrapStation()
    router.push({ name: 'dashboard' })
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.code === 'locked') {
        error.value = '登录失败次数过多,已临时锁定(10 分钟后重试)'
      } else if (err.code === 'config_missing') {
        error.value = '后端未配置密码 hash;默认密码为 cc-station'
      } else {
        error.value = '密码不正确'
      }
    } else {
      error.value = '网络错误或后端未启动'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="min-h-screen flex items-center justify-center bg-bg p-6 font-sans">
    <div class="fixed inset-0 pointer-events-none overflow-hidden">
      <div class="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-accent/10 blur-3xl" />
      <div class="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-success/10 blur-3xl" />
    </div>

    <div class="relative w-full max-w-sm">
      <div class="text-center mb-8 space-y-2">
        <div
          class="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-accent to-accent/60 shadow-lg mb-2"
        >
          <Sparkles class="w-5 h-5 text-white" :stroke-width="2.5" />
        </div>
        <h1 class="text-2xl font-semibold text-text tracking-tight">Claude Code Station</h1>
        <p class="text-sm text-text-dim">你的个人 AI 工作站</p>
      </div>

      <form
        class="p-6 bg-surface/60 backdrop-blur-md border border-border/60 rounded-2xl shadow-pop space-y-4"
        @submit.prevent="submit"
      >
        <div class="space-y-1.5">
          <label for="pwd" class="text-xs font-medium text-text-dim">密码</label>
          <div class="relative">
            <Lock class="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-dim" />
            <input
              id="pwd"
              v-model="password"
              :type="showPwd ? 'text' : 'password'"
              autofocus
              placeholder="未配置时默认 cc-station"
              class="w-full h-11 pl-9 pr-10 rounded-lg bg-surface-2/40 border border-border/50 text-sm text-text placeholder-text-dim/60 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
            />
            <button
              type="button"
              class="absolute right-3 top-1/2 -translate-y-1/2 text-text-dim hover:text-text"
              :aria-label="showPwd ? '隐藏密码' : '显示密码'"
              @click="showPwd = !showPwd"
            >
              <Eye v-if="!showPwd" class="w-4 h-4" />
              <EyeOff v-else class="w-4 h-4" />
            </button>
          </div>
        </div>
        <div
          v-if="error"
          class="flex items-start gap-2 p-2.5 rounded-lg bg-danger/10 border border-danger/30"
        >
          <AlertCircle class="w-4 h-4 text-danger shrink-0 mt-0.5" />
          <p class="text-xs text-danger leading-relaxed">{{ error }}</p>
        </div>
        <Button full-width type="submit" size="lg" :loading="loading" :disabled="!password">
          登录
        </Button>
        <p class="text-[11px] text-text-dim text-center">
          Session cookie · HttpOnly · 5 次失败锁定 10 分钟
        </p>
      </form>

      <p class="mt-6 text-center text-[11px] text-text-dim">
        v0.3.1 · 127.0.0.1:5175 · 本机单用户
      </p>
    </div>
  </main>
</template>
