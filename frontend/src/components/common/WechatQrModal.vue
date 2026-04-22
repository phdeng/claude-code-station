<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { Copy, RefreshCw, CheckCircle2, Loader2 } from 'lucide-vue-next'
import Modal from './Modal.vue'
import Button from './Button.vue'
import Badge from './Badge.vue'
import { useWechatStore } from '@/stores/wechat'
import { useToast } from '@/composables/useToast'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()

const wechat = useWechatStore()
const toast = useToast()

const fetching = ref(false)
const imgFailed = ref(false)

const status = computed(() => wechat.status)
const qrUrl = computed(() => status.value.qr?.url)
const expiresAt = computed(() => status.value.qr?.expiresAt)
const now = ref(Date.now())
let tick: number | null = null

const remainSec = computed(() => {
  if (!expiresAt.value) return 0
  return Math.max(0, Math.floor((expiresAt.value - now.value) / 1000))
})

/** 用 qrserver.com 把 URL 渲成 PNG;失败时降级为纯文本 */
const qrImgSrc = computed(() => {
  if (!qrUrl.value) return ''
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(qrUrl.value)}`
})

async function refresh() {
  fetching.value = true
  imgFailed.value = false
  try {
    await wechat.reconnect()
    await wechat.loadStatus()
  } catch (err) {
    toast.danger('重新拉起扫码失败', { description: String(err) })
  } finally {
    fetching.value = false
  }
}

async function copyUrl() {
  if (!qrUrl.value) return
  try {
    await navigator.clipboard.writeText(qrUrl.value)
    toast.success('登录链接已复制')
  } catch {
    toast.warning('复制失败 · 请手动长按 URL 选择')
  }
}

watch(
  () => props.modelValue,
  async (open) => {
    if (open) {
      await wechat.loadStatus()
      if (!qrUrl.value && status.value.status !== 'online') await refresh()
    }
  },
)

onMounted(() => {
  tick = window.setInterval(() => (now.value = Date.now()), 1000)
})
onBeforeUnmount(() => {
  if (tick !== null) window.clearInterval(tick)
})

function close(v: boolean) {
  emit('update:modelValue', v)
}
</script>

<template>
  <Modal
    :model-value="modelValue"
    title="扫码登录微信"
    description="用 Station 绑定的微信号扫下方二维码"
    size="md"
    @update:model-value="close"
  >
    <div class="space-y-4">
      <!-- 状态条 -->
      <div class="flex items-center gap-2 text-xs">
        <Badge v-if="status.status === 'online'" variant="success" dot>
          已登录 · {{ status.loggedInUserId }}
        </Badge>
        <Badge v-else-if="status.status === 'awaiting_scan'" variant="accent" dot>
          等待扫码
        </Badge>
        <Badge v-else-if="status.status === 'error'" variant="danger" dot>
          异常 · {{ status.lastError ?? '未知错误' }}
        </Badge>
        <Badge v-else-if="status.status === 'offline'" variant="warning" dot>离线</Badge>
        <Badge v-else dot>{{ status.status }}</Badge>
        <Badge v-if="status.isMocked" variant="warning">mock 通道</Badge>
      </div>

      <!-- 已登录态 -->
      <div
        v-if="status.status === 'online'"
        class="p-6 bg-success/5 border border-success/30 rounded-xl text-center space-y-2"
      >
        <CheckCircle2 class="w-10 h-10 mx-auto text-success" />
        <p class="text-sm text-text font-medium">微信已登录</p>
        <p class="text-xs text-text-dim font-mono break-all">
          {{ status.loggedInUserId ?? '(未知 userId)' }}
        </p>
      </div>

      <!-- 等待扫码 -->
      <div
        v-else-if="qrUrl"
        class="p-4 bg-surface-2/40 border border-border/50 rounded-xl space-y-3"
      >
        <div class="flex flex-col items-center gap-3">
          <div class="w-[240px] h-[240px] bg-white rounded-lg flex items-center justify-center overflow-hidden relative">
            <img
              v-if="!imgFailed"
              :src="qrImgSrc"
              alt="WeChat QR"
              class="w-full h-full object-contain"
              @error="imgFailed = true"
            />
            <div
              v-else
              class="p-3 text-[10px] text-text-dim font-mono break-all leading-snug text-center"
            >
              二维码加载失败<br />
              请复制下方链接后在手机端打开
            </div>
          </div>
          <p v-if="remainSec > 0" class="text-[11px] text-text-dim tabular-nums">
            {{ remainSec }} 秒后过期
          </p>
          <p v-else class="text-[11px] text-warning">二维码已过期 · 请刷新</p>
        </div>
        <div class="flex items-center gap-2 bg-surface/40 border border-border/40 rounded-lg px-3 py-2">
          <code class="text-[10.5px] font-mono text-text-dim flex-1 min-w-0 truncate">{{ qrUrl }}</code>
          <button
            class="shrink-0 h-6 w-6 rounded hover:bg-surface-2 flex items-center justify-center text-text-dim hover:text-text"
            aria-label="复制链接"
            @click="copyUrl"
          >
            <Copy class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <!-- 其他态 · 引导刷新 -->
      <div
        v-else
        class="p-6 bg-surface-2/30 border border-dashed border-border/60 rounded-xl text-center space-y-2"
      >
        <p class="text-sm text-text-dim">暂无可用二维码</p>
        <p class="text-[11px] text-text-dim/70">
          点下方按钮重新拉起登录,或检查 Settings 中 <code class="font-mono text-text">wechat.enabled</code> 是否已开启
        </p>
      </div>
    </div>

    <template #footer>
      <Button variant="ghost" @click="close(false)">关闭</Button>
      <Button :disabled="fetching" @click="refresh">
        <template #prefix>
          <Loader2 v-if="fetching" class="w-3.5 h-3.5 animate-spin" />
          <RefreshCw v-else class="w-3.5 h-3.5" />
        </template>
        {{ fetching ? '拉起中' : '刷新二维码' }}
      </Button>
    </template>
  </Modal>
</template>
