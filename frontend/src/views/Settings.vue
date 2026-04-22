<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Mail,
  MessageCircle,
  User,
  Lock,
  Activity,
  Server,
  Eye,
  RefreshCcw,
  ScrollText,
  ShieldCheck,
  Inbox,
  QrCode,
  LogOut,
} from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { useWechatStore } from '@/stores/wechat'
import { useToast } from '@/composables/useToast'
import { api } from '@/api/client'
import Button from '@/components/common/Button.vue'
import Badge from '@/components/common/Badge.vue'
import WechatQrModal from '@/components/common/WechatQrModal.vue'

const settings = useSettingsStore()
const wechat = useWechatStore()
const toast = useToast()

onMounted(() => {
  if (!wechat.status.status || wechat.status.status === 'logged_out') wechat.loadStatus()
})

const wechatQrOpen = ref(false)

// 逗号分隔白名单 ↔ string[] 之间同步
const allowedWxIdsCsv = computed({
  get: () => settings.data.wechat.allowedWxIds.join(', '),
  set: (v: string) => {
    settings.data.wechat.allowedWxIds = v
      .split(/[,\s]+/)
      .map((x) => x.trim())
      .filter(Boolean)
  },
})

async function wechatReconnect() {
  try {
    await wechat.reconnect()
    toast.success('已尝试拉起微信登录')
  } catch (err) {
    toast.danger('拉起失败', { description: String(err) })
  }
}

async function wechatDisconnect() {
  try {
    await wechat.disconnect()
    toast.info('已断开微信')
  } catch (err) {
    toast.danger('断开失败', { description: String(err) })
  }
}

// patch 辅助:字段改了就 PATCH 到后端
let patchTimer: number | null = null
const pending: Record<string, unknown> = {}

function schedulePatch() {
  if (patchTimer !== null) window.clearTimeout(patchTimer)
  patchTimer = window.setTimeout(async () => {
    patchTimer = null
    try {
      await settings.update({ ...pending })
      Object.keys(pending).forEach((k) => delete pending[k])
    } catch (err) {
      toast.danger('保存失败', { description: String(err) })
    }
  }, 400)
}

// 暂未使用(字段改变后用"保存"按钮一次性 update)
void schedulePatch
void pending

type FieldType = 'text' | 'number' | 'password' | 'email'

interface Field {
  label: string
  hint?: string
  value: string | number
  type: FieldType
  disabled?: boolean
  onChange?: (v: string) => void
  mono?: boolean
}

function textField(
  label: string,
  value: string,
  onChange: (v: string) => void,
  opts: Partial<Field> = {},
): Field {
  return { label, value, type: 'text', onChange, ...opts }
}
function numberField(
  label: string,
  value: number,
  onChange: (v: string) => void,
  opts: Partial<Field> = {},
): Field {
  return { label, value, type: 'number', onChange, ...opts }
}
function passwordField(
  label: string,
  value: string,
  onChange: (v: string) => void,
  opts: Partial<Field> = {},
): Field {
  return { label, value, type: 'password', onChange, mono: true, ...opts }
}

// ─────────────────────────────────────────────────────────
// 邮件:两个角色账号 —— Station 技术账号 + 用户日常账号
// ─────────────────────────────────────────────────────────

const stationFields = computed<Field[]>(() => [
  textField(
    '展示名',
    settings.data.email.station.displayName,
    (v) => (settings.data.email.station.displayName = v),
    { hint: '发件时显示的名字,例如 "Claude Code Station"' },
  ),
  textField(
    '邮箱地址',
    settings.data.email.station.address,
    (v) => (settings.data.email.station.address = v),
    { hint: 'Station 登录 SMTP/IMAP 的账号;也是通知邮件的发件人', mono: true },
  ),
  textField(
    'SMTP 主机',
    settings.data.email.station.smtpHost,
    (v) => (settings.data.email.station.smtpHost = v),
    { mono: true },
  ),
  numberField(
    'SMTP 端口',
    settings.data.email.station.smtpPort,
    (v) => (settings.data.email.station.smtpPort = Number(v)),
  ),
  passwordField(
    'SMTP 密码',
    settings.data.email.station.smtpPassword,
    (v) => (settings.data.email.station.smtpPassword = v),
    { hint: 'Gmail 建议用 App Password,不要用主密码' },
  ),
  textField(
    'IMAP 主机',
    settings.data.email.station.imapHost,
    (v) => (settings.data.email.station.imapHost = v),
    { mono: true },
  ),
  numberField(
    'IMAP 端口',
    settings.data.email.station.imapPort,
    (v) => (settings.data.email.station.imapPort = Number(v)),
  ),
  passwordField(
    'IMAP 密码',
    settings.data.email.station.imapPassword,
    (v) => (settings.data.email.station.imapPassword = v),
    { hint: '通常和 SMTP App Password 相同' },
  ),
  numberField(
    'IMAP 轮询(秒)',
    settings.data.email.station.pollIntervalSeconds,
    (v) => (settings.data.email.station.pollIntervalSeconds = Number(v)),
    { hint: '多久拉一次 UNSEEN 邮件,默认 30s' },
  ),
])

const userFields = computed<Field[]>(() => [
  textField(
    '展示名',
    settings.data.email.user.displayName,
    (v) => (settings.data.email.user.displayName = v),
  ),
  textField(
    '邮箱地址(ALLOWED_SENDER)',
    settings.data.email.user.address,
    (v) => (settings.data.email.user.address = v),
    { hint: 'Station 只接受来自这个地址的邮件;通知也只发给这里', mono: true },
  ),
  textField(
    'REPLY_TOKEN',
    settings.data.email.replyToken,
    (v) => (settings.data.email.replyToken = v),
    { hint: '入件正文必须包含此 token,二次防伪', mono: true },
  ),
])

const securityFields = computed<Field[]>(() => [
  textField(
    '绑定地址',
    settings.data.security.bindHost,
    (v) => (settings.data.security.bindHost = v as '127.0.0.1' | '0.0.0.0'),
    { hint: '默认 127.0.0.1 仅本机;0.0.0.0 暴露到局域网要慎重', mono: true },
  ),
  numberField(
    '登录失败上限',
    settings.data.security.maxLoginAttempts,
    (v) => (settings.data.security.maxLoginAttempts = Number(v)),
  ),
  numberField(
    'Session 生命周期(小时)',
    settings.data.security.sessionLifetimeHours,
    (v) => (settings.data.security.sessionLifetimeHours = Number(v)),
  ),
])

const behaviorFields = computed<Field[]>(() => [
  numberField(
    '最大并发 Worker',
    settings.data.behavior.maxConcurrentJobs,
    (v) => (settings.data.behavior.maxConcurrentJobs = Number(v)),
    { hint: '全局同时运行的 Claude 子进程上限' },
  ),
  numberField(
    '任务超时(分钟)',
    settings.data.behavior.taskTimeoutMinutes,
    (v) => (settings.data.behavior.taskTimeoutMinutes = Number(v)),
  ),
  numberField(
    '通知合并窗口(分钟)',
    settings.data.behavior.digestWindowMinutes,
    (v) => (settings.data.behavior.digestWindowMinutes = Number(v)),
    { hint: '同项目的普通通知在此窗口内合并成一封摘要' },
  ),
  numberField(
    '项目扫描间隔(秒)',
    settings.data.behavior.projectScanIntervalSeconds,
    (v) => (settings.data.behavior.projectScanIntervalSeconds = Number(v)),
  ),
])

const systemFields = computed<Field[]>(() => [
  textField('版本', settings.data.system.version, () => {}, { disabled: true, mono: true }),
  textField('数据目录', settings.data.system.dataDir, () => {}, { disabled: true, mono: true }),
])

async function testStationConnection() {
  try {
    const result = await api.post<{ smtp: boolean; imap: boolean; mock: Record<string, boolean> }>(
      '/system/test-email',
    )
    if (result.smtp && result.imap) {
      toast.success('连接正常', { description: `SMTP + IMAP 均握手成功(${result.mock.smtp ? 'mock' : 'real'})` })
    } else {
      toast.warning('部分连接失败', { description: `SMTP:${result.smtp ? '✓' : '✗'}  IMAP:${result.imap ? '✓' : '✗'}` })
    }
  } catch (err) {
    toast.danger('测试失败', { description: String(err) })
  }
}

async function saveAll() {
  try {
    await settings.update(settings.data as Parameters<typeof settings.update>[0])
    toast.success('设置已保存')
  } catch (err) {
    toast.danger('保存失败', { description: String(err) })
  }
}
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-3xl mx-auto space-y-6">
    <header class="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <h1 class="text-2xl font-semibold text-text tracking-tight">设置</h1>
        <p class="mt-1 text-sm text-text-dim">
          Station 的运行配置 · 原型阶段仅持久化到 localStorage
        </p>
      </div>
      <RouterLink :to="{ name: 'audit-log' }">
        <Button variant="secondary">
          <template #prefix><ScrollText class="w-3.5 h-3.5" /></template>
          审计日志
        </Button>
      </RouterLink>
    </header>

    <!-- 微信账号 · 第二通讯通道(置顶) -->
    <section class="space-y-4">
      <div class="flex items-center gap-2">
        <MessageCircle class="w-4 h-4 text-text-dim" />
        <h2 class="text-sm font-semibold text-text">微信账号</h2>
        <Badge variant="accent">两个账号</Badge>
      </div>
      <p class="text-xs text-text-dim leading-relaxed">
        和邮件通道类似,微信通道也涉及两个角色:
        <strong class="text-text">Station 机器人</strong>(Station 登录的企业微信/iLink 账号)和
        <strong class="text-text">目标用户微信</strong>(白名单内的 <code class="font-mono">wxUserId</code>,也是通知接收人)。
        MVP 只支持私聊。
      </p>

      <article class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
        <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
          <div class="w-8 h-8 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0">
            <Server class="w-4 h-4" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-sm font-semibold text-text">Station 机器人</h3>
              <Badge variant="accent" dot>技术账号</Badge>
              <Badge v-if="wechat.status.status === 'online'" variant="success" dot>
                在线 · {{ wechat.status.loggedInUserId ?? '' }}
              </Badge>
              <Badge v-else-if="wechat.status.status === 'awaiting_scan'" variant="accent" dot>
                等待扫码
              </Badge>
              <Badge v-else-if="wechat.status.status === 'error'" variant="danger" dot>
                异常
              </Badge>
              <Badge v-else variant="warning" dot>离线</Badge>
              <Badge v-if="wechat.status.isMocked" variant="warning">mock</Badge>
            </div>
            <p class="text-[11px] text-text-dim mt-0.5">
              Station 用来收发微信消息的机器人登录身份
            </p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" @click="wechatQrOpen = true">
              <template #prefix><QrCode class="w-3 h-3" /></template>
              扫码登录
            </Button>
            <Button
              v-if="wechat.status.status === 'online'"
              variant="ghost"
              size="sm"
              @click="wechatDisconnect"
            >
              <template #prefix><LogOut class="w-3 h-3" /></template>
              断开
            </Button>
            <Button v-else variant="ghost" size="sm" @click="wechatReconnect">
              <template #prefix><RefreshCcw class="w-3 h-3" /></template>
              重连
            </Button>
          </div>
        </header>
        <div class="divide-y divide-border/30">
          <div class="px-5 py-3 flex items-center gap-3">
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">启用微信通道</label>
              <p class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                关闭后 Station 启动时不会拉起 wechat-sdk
              </p>
            </div>
            <label class="flex items-center gap-2 cursor-pointer select-none">
              <input
                v-model="settings.data.wechat.enabled"
                type="checkbox"
                class="w-4 h-4 rounded border-border/50 bg-surface-2/40 text-accent focus:ring-2 focus:ring-accent/30"
              />
              <span class="text-xs text-text-dim">
                {{ settings.data.wechat.enabled ? '已启用' : '已关闭' }}
              </span>
            </label>
          </div>
          <div class="px-5 py-3 flex items-center gap-3">
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">Bot 展示名</label>
              <p class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                日志 / 通知里显示的 Station 机器人名字
              </p>
            </div>
            <input
              v-model="settings.data.wechat.station.botNickname"
              type="text"
              class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
            />
          </div>
          <div class="px-5 py-3 flex items-center gap-3">
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">凭据目录</label>
              <p class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                wechat-sdk 登录态 / tokens 存放位置
              </p>
            </div>
            <input
              v-model="settings.data.wechat.station.storageDir"
              type="text"
              class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
            />
          </div>
        </div>
      </article>

      <article class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
        <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
          <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
            <User class="w-4 h-4" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-semibold text-text">目标用户微信</h3>
              <Badge variant="success" dot>allow-list 主入口</Badge>
            </div>
            <p class="text-[11px] text-text-dim mt-0.5">
              你自己的微信 wxUserId —— Station 只接受它发来的私聊,也只向它回推通知
            </p>
          </div>
        </header>
        <div class="divide-y divide-border/30">
          <div class="px-5 py-3 flex items-center gap-3">
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">展示名</label>
            </div>
            <input
              v-model="settings.data.wechat.user.displayName"
              type="text"
              class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
            />
          </div>
          <div class="px-5 py-3 flex items-center gap-3">
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">wxUserId</label>
              <p class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                iLink 里的稳定 ID,例如 <code class="font-mono">xxx@im.wechat</code>
              </p>
            </div>
            <input
              v-model="settings.data.wechat.user.wxUserId"
              type="text"
              class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
            />
          </div>
          <div class="px-5 py-3 flex items-center gap-3">
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">额外白名单</label>
              <p class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                多个 wxUserId 用逗号或空格分隔;留空则仅允许上方一个
              </p>
            </div>
            <input
              v-model="allowedWxIdsCsv"
              type="text"
              placeholder="alice@im.wechat, bob@im.wechat"
              class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition"
            />
          </div>
        </div>
      </article>

      <div class="p-4 bg-surface-2/30 border border-border/40 rounded-xl flex gap-3 items-start">
        <ShieldCheck class="w-4 h-4 text-text-dim mt-0.5 shrink-0" />
        <div class="text-[11.5px] text-text-dim leading-relaxed space-y-1">
          <p class="font-medium text-text">微信流向</p>
          <p>
            收件 · 白名单内的
            <code class="font-mono text-text">wxUserId</code>
            → Station 机器人(wechat-sdk onMessage)→ 危险词过滤 → 建任务
          </p>
          <p>
            发件 · Station 机器人 sendText / sendImage → 仅回到原发件人
          </p>
        </div>
      </div>
    </section>

    <WechatQrModal v-model="wechatQrOpen" />

    <!-- 邮件角色账号 · 高亮区 -->
    <section class="space-y-4">
      <div class="flex items-center gap-2">
        <Mail class="w-4 h-4 text-text-dim" />
        <h2 class="text-sm font-semibold text-text">邮件角色账号</h2>
        <Badge variant="accent">两个账号</Badge>
      </div>
      <p class="text-xs text-text-dim leading-relaxed">
        Station 的邮件通道涉及两个不同角色的账号:
        <strong class="text-text">Station 邮箱</strong>(Station 自己登录收发)和
        <strong class="text-text">目标用户邮箱</strong>(唯一允许的发件人,也是通知收件人)。
        二者可以是同一个邮箱但强烈不建议 —— 会绕过白名单。
      </p>

      <!-- Station account -->
      <article class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
        <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
          <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
            <Server class="w-4 h-4" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-semibold text-text">Station 邮箱</h3>
              <Badge variant="accent" dot>技术账号</Badge>
            </div>
            <p class="text-[11px] text-text-dim mt-0.5">
              Station 登录 SMTP 发通知 + IMAP 收指令用的专属账号,不是你的日常邮箱
            </p>
          </div>
          <Button variant="ghost" size="sm" @click="testStationConnection">
            <template #prefix><Eye class="w-3 h-3" /></template>
            测试连接
          </Button>
        </header>
        <div class="divide-y divide-border/30">
          <div
            v-for="item in stationFields"
            :key="item.label"
            class="px-5 py-3 flex items-center gap-3"
          >
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">{{ item.label }}</label>
              <p v-if="item.hint" class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                {{ item.hint }}
              </p>
            </div>
            <input
              :value="item.value"
              :type="item.type"
              :disabled="item.disabled"
              :class="[
                'flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm disabled:opacity-50 focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition',
                item.mono ? 'font-mono' : '',
              ]"
              @input="(e) => item.onChange?.((e.target as HTMLInputElement).value)"
            />
          </div>
        </div>
      </article>

      <!-- User account -->
      <article class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
        <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
          <div class="w-8 h-8 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0">
            <User class="w-4 h-4" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-semibold text-text">目标用户邮箱</h3>
              <Badge variant="success" dot>ALLOWED_SENDER</Badge>
            </div>
            <p class="text-[11px] text-text-dim mt-0.5">
              你自己的日常邮箱 —— Station 的所有通知发给它,也只接受它发来的指令
            </p>
          </div>
        </header>
        <div class="divide-y divide-border/30">
          <div
            v-for="item in userFields"
            :key="item.label"
            class="px-5 py-3 flex items-center gap-3"
          >
            <div class="w-[200px] shrink-0">
              <label class="text-xs text-text-dim block">{{ item.label }}</label>
              <p v-if="item.hint" class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">
                {{ item.hint }}
              </p>
            </div>
            <input
              :value="item.value"
              :type="item.type"
              :class="[
                'flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm focus:outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/20 transition',
                item.mono ? 'font-mono' : '',
              ]"
              @input="(e) => item.onChange?.((e.target as HTMLInputElement).value)"
            />
          </div>
        </div>
      </article>

      <!-- Flow hint -->
      <div class="p-4 bg-surface-2/30 border border-border/40 rounded-xl flex gap-3 items-start">
        <ShieldCheck class="w-4 h-4 text-text-dim mt-0.5 shrink-0" />
        <div class="text-[11.5px] text-text-dim leading-relaxed space-y-1">
          <p class="font-medium text-text">邮件流向</p>
          <p>
            收件 ·
            <code class="font-mono text-text">{{ settings.data.email.user.address }}</code>
            →
            <code class="font-mono text-text">{{ settings.data.email.station.address }}</code>
            (Station IMAP 拉取,白名单 + reply_token 校验)
          </p>
          <p>
            发件 ·
            <code class="font-mono text-text">{{ settings.data.email.station.address }}</code>
            →
            <code class="font-mono text-text">{{ settings.data.email.user.address }}</code>
            (Station SMTP 发送,仅此一个目标)
          </p>
        </div>
      </div>
    </section>

    <!-- 安全 -->
    <section class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
      <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
        <Lock class="w-4 h-4 mt-0.5 text-text-dim" />
        <div class="flex-1">
          <h2 class="text-sm font-semibold text-text">安全</h2>
          <p class="text-[11px] text-text-dim mt-0.5">登录、绑定地址、危险词</p>
        </div>
      </header>
      <div class="divide-y divide-border/30">
        <div v-for="item in securityFields" :key="item.label" class="px-5 py-3 flex items-center gap-3">
          <div class="w-[200px] shrink-0">
            <label class="text-xs text-text-dim block">{{ item.label }}</label>
            <p v-if="item.hint" class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">{{ item.hint }}</p>
          </div>
          <input
            :value="item.value"
            :type="item.type"
            :class="[
              'flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm',
              item.mono ? 'font-mono' : '',
            ]"
            @input="(e) => item.onChange?.((e.target as HTMLInputElement).value)"
          />
        </div>
      </div>
    </section>

    <!-- 行为 -->
    <section class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
      <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
        <Activity class="w-4 h-4 mt-0.5 text-text-dim" />
        <div class="flex-1">
          <h2 class="text-sm font-semibold text-text">行为</h2>
          <p class="text-[11px] text-text-dim mt-0.5">并发、超时、合并窗口</p>
        </div>
      </header>
      <div class="divide-y divide-border/30">
        <div v-for="item in behaviorFields" :key="item.label" class="px-5 py-3 flex items-center gap-3">
          <div class="w-[200px] shrink-0">
            <label class="text-xs text-text-dim block">{{ item.label }}</label>
            <p v-if="item.hint" class="text-[10px] text-text-dim/70 mt-0.5 leading-snug">{{ item.hint }}</p>
          </div>
          <input
            :value="item.value"
            :type="item.type"
            class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono"
            @input="(e) => item.onChange?.((e.target as HTMLInputElement).value)"
          />
        </div>
      </div>
    </section>

    <!-- 系统 -->
    <section class="bg-surface/40 border border-border/50 rounded-xl overflow-hidden">
      <header class="px-5 py-3 border-b border-border/50 flex items-start gap-3">
        <Inbox class="w-4 h-4 mt-0.5 text-text-dim" />
        <div class="flex-1">
          <h2 class="text-sm font-semibold text-text">系统</h2>
          <p class="text-[11px] text-text-dim mt-0.5">版本、数据目录</p>
        </div>
      </header>
      <div class="divide-y divide-border/30">
        <div v-for="item in systemFields" :key="item.label" class="px-5 py-3 flex items-center gap-3">
          <div class="w-[200px] shrink-0">
            <label class="text-xs text-text-dim block">{{ item.label }}</label>
          </div>
          <input
            :value="item.value"
            :type="item.type"
            :disabled="item.disabled"
            class="flex-1 h-9 px-3 rounded-lg bg-surface-2/40 border border-border/50 text-sm font-mono disabled:opacity-50"
            @input="(e) => item.onChange?.((e.target as HTMLInputElement).value)"
          />
        </div>
      </div>
    </section>

    <!-- 保存按钮 -->
    <section class="flex items-center justify-end gap-2">
      <Button @click="saveAll">
        <template #prefix><RefreshCcw class="w-3.5 h-3.5" /></template>
        保存全部设置
      </Button>
    </section>
  </div>
</template>
