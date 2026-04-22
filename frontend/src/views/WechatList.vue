<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { MessageCircle, ArrowDown, ArrowUp, QrCode, Wifi, WifiOff, FlaskConical, Send, Loader2 } from 'lucide-vue-next'
import { useWechatStore } from '@/stores/wechat'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from '@/composables/useToast'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import SegmentedControl from '@/components/common/SegmentedControl.vue'
import WechatQrModal from '@/components/common/WechatQrModal.vue'
import { formatRelative } from '@/utils/format'

const wechat = useWechatStore()
const settings = useSettingsStore()
const toast = useToast()
const filter = ref<'all' | 'inbound' | 'outbound'>('all')
const qrOpen = ref(false)

const injectWxId = ref('')
const injectText = ref('测试 · 帮我写个 hello world')
const injecting = ref(false)

onMounted(async () => {
  await Promise.all([wechat.load(), wechat.loadStatus()])
  // 默认用 Settings 里填的用户 wxUserId,方便通过白名单
  if (!injectWxId.value) injectWxId.value = settings.data.wechat.user.wxUserId || 'test-user@im.wechat'
})

async function runInject() {
  injecting.value = true
  try {
    await wechat.injectIncoming({ wxUserId: injectWxId.value.trim(), text: injectText.value })
    toast.success('已注入 mock 消息')
  } catch (err) {
    toast.danger('注入失败', { description: String(err) })
  } finally {
    injecting.value = false
  }
}

const list = computed(() => {
  if (filter.value === 'inbound') return wechat.inbound
  if (filter.value === 'outbound') return wechat.outbound
  return wechat.sorted
})

const online = computed(() => wechat.status.status === 'online')
const awaitingScan = computed(() => wechat.status.status === 'awaiting_scan')
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-5">
    <header class="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <h1 class="text-2xl font-semibold text-text tracking-tight">微信</h1>
        <p class="mt-1 text-sm text-text-dim">
          通过微信机器人收发任务指令 · 24h 内 {{ wechat.last24h.length }} 条
        </p>
      </div>
      <div class="flex items-center gap-2">
        <Badge
          v-if="(wechat.status.replyQueueLength ?? 0) > 0"
          variant="accent"
        >
          <Loader2 class="w-3 h-3 animate-spin" />
          回复池 {{ wechat.status.replyQueueLength }} 条
        </Badge>
        <Badge v-if="online" variant="success" dot>
          <Wifi class="w-3 h-3" />
          已登录
        </Badge>
        <Badge v-else-if="awaitingScan" variant="accent" dot>等待扫码</Badge>
        <Badge v-else variant="warning" dot>
          <WifiOff class="w-3 h-3" />
          离线
        </Badge>
        <Button variant="secondary" @click="qrOpen = true">
          <template #prefix><QrCode class="w-3.5 h-3.5" /></template>
          {{ online ? '账号状态' : '扫码登录' }}
        </Button>
      </div>
    </header>

    <SegmentedControl
      v-model="filter"
      :options="[
        { value: 'all', label: '全部', count: wechat.sorted.length },
        { value: 'inbound', label: '收到', count: wechat.inbound.length },
        { value: 'outbound', label: '发出', count: wechat.outbound.length },
      ]"
    />

    <!-- Dev 注入工具 · 仅 mock 通道可见 -->
    <section
      v-if="wechat.status.isMocked"
      class="p-4 bg-warning/5 border border-warning/30 rounded-xl space-y-2"
    >
      <div class="flex items-center gap-2">
        <FlaskConical class="w-4 h-4 text-warning" />
        <h3 class="text-xs font-semibold text-warning uppercase tracking-wider">
          Mock 开发工具 · 注入一条"手机端发来的消息"
        </h3>
      </div>
      <p class="text-[11px] text-text-dim leading-relaxed">
        wxUserId 需要在 Settings → 微信白名单内(默认取"目标用户微信")才不会被拒收。
      </p>
      <div class="flex flex-col md:flex-row gap-2">
        <input
          v-model="injectWxId"
          placeholder="wxUserId · 例: test-user@im.wechat"
          class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono focus:outline-none focus:border-warning/50 focus:ring-2 focus:ring-warning/20 transition"
        />
        <input
          v-model="injectText"
          placeholder="消息正文"
          class="flex-[2] h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm focus:outline-none focus:border-warning/50 focus:ring-2 focus:ring-warning/20 transition"
          @keyup.enter="runInject"
        />
        <Button :disabled="injecting || !injectWxId.trim() || !injectText.trim()" @click="runInject">
          <template #prefix><Send class="w-3.5 h-3.5" /></template>
          {{ injecting ? '注入中' : '注入' }}
        </Button>
      </div>
    </section>

    <section
      class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden divide-y divide-border/30"
    >
      <RouterLink
        v-for="m in list"
        :key="m.id"
        :to="{ name: 'wechat-detail', params: { id: m.id } }"
        class="flex items-start gap-3 px-4 py-3 hover:bg-surface/60 transition"
      >
        <div
          class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          :class="m.direction === 'inbound' ? 'bg-accent/10 text-accent' : 'bg-success/10 text-success'"
        >
          <ArrowDown v-if="m.direction === 'inbound'" class="w-4 h-4" />
          <ArrowUp v-else class="w-4 h-4" />
        </div>
        <div class="flex-1 min-w-0 space-y-0.5">
          <div class="flex items-center gap-2">
            <p class="text-sm font-medium text-text truncate flex-1">
              {{ m.text || `[${m.type}]` }}
            </p>
            <span class="text-[10.5px] text-text-dim tabular-nums shrink-0">
              {{ formatRelative(m.createdAt) }}
            </span>
          </div>
          <p class="text-xs text-text-dim truncate">
            {{ m.direction === 'inbound' ? '来自' : '发往' }}
            <span class="text-text font-mono">{{ m.wxUserId }}</span>
          </p>
          <p
            v-if="m.direction === 'inbound' && m.replyMessageId && wechat.byId(m.replyMessageId)"
            class="text-xs text-success/90 truncate border-l-2 border-success/40 pl-2 mt-1"
          >
            ↳ {{ wechat.byId(m.replyMessageId)!.text }}
          </p>
          <div class="flex items-center gap-1.5 flex-wrap pt-1">
            <Badge v-if="m.type !== 'text'" variant="accent">{{ m.type }}</Badge>
            <Badge v-if="m.classification?.urgency === 'urgent'" variant="urgent">紧急</Badge>
            <Badge
              v-if="m.direction === 'inbound' && m.replyMessageId"
              variant="success"
              dot
            >已回复</Badge>
            <Badge
              v-else-if="m.direction === 'inbound'"
              variant="warning"
              dot
            >待回复</Badge>
            <Badge v-if="m.sendStatus === 'failed'" variant="danger" dot>发送失败</Badge>
            <Badge v-else-if="m.sendStatus === 'sent'" variant="success" dot>已发送</Badge>
            <Badge v-else-if="m.sendStatus === 'skipped_offline'" variant="warning" dot>离线跳过</Badge>
          </div>
        </div>
      </RouterLink>
      <div
        v-if="!list.length"
        class="py-12 text-center text-sm text-text-dim flex flex-col items-center gap-2"
      >
        <MessageCircle class="w-8 h-8 opacity-40" />
        暂无消息
        <p class="text-[11px] text-text-dim/70 max-w-xs leading-relaxed">
          登录后,Station 绑定的微信账号收到私聊消息时将出现在这里
        </p>
      </div>
    </section>

    <WechatQrModal v-model="qrOpen" />
  </div>
</template>
