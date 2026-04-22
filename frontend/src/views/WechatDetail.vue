<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { ArrowLeft, ArrowDown, ArrowUp, Brain, Image as ImageIcon } from 'lucide-vue-next'
import { useWechatStore } from '@/stores/wechat'
import { formatDate } from '@/utils/format'
import Badge from '@/components/common/Badge.vue'

const route = useRoute()
const wechat = useWechatStore()

onMounted(() => {
  if (!wechat.loaded) wechat.load()
})

const msg = computed(() => wechat.byId(String(route.params.id ?? '')))
</script>

<template>
  <div class="p-4 md:p-6 lg:p-8 max-w-3xl mx-auto space-y-5">
    <RouterLink
      :to="{ name: 'wechat' }"
      class="inline-flex items-center gap-1.5 text-xs text-text-dim hover:text-text"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      返回微信列表
    </RouterLink>

    <article v-if="msg" class="space-y-5">
      <header class="space-y-3">
        <div class="flex items-center gap-2">
          <span
            class="w-8 h-8 rounded-lg flex items-center justify-center"
            :class="msg.direction === 'inbound' ? 'bg-accent/10 text-accent' : 'bg-success/10 text-success'"
          >
            <ArrowDown v-if="msg.direction === 'inbound'" class="w-4 h-4" />
            <ArrowUp v-else class="w-4 h-4" />
          </span>
          <span class="text-xs font-semibold uppercase tracking-wider text-text-dim">
            {{ msg.direction === 'inbound' ? '收到消息' : '发出消息' }}
          </span>
          <Badge v-if="msg.type !== 'text'" variant="accent">{{ msg.type }}</Badge>
        </div>
        <div class="text-xs text-text-dim space-y-1">
          <p>
            <span class="text-text-dim/70">{{ msg.direction === 'inbound' ? 'From' : 'To' }}</span>
            · <span class="text-text font-mono">{{ msg.wxUserId }}</span>
          </p>
          <p>
            <span class="text-text-dim/70">时间</span> · {{ formatDate(msg.createdAt) }}
          </p>
          <p v-if="msg.taskId">
            <span class="text-text-dim/70">关联任务</span> ·
            <RouterLink
              :to="{ name: 'task-detail-full', params: { id: msg.taskId } }"
              class="text-accent font-mono hover:underline"
            >
              #{{ msg.taskId.slice(-6) }}
            </RouterLink>
          </p>
          <p v-if="msg.quotedMessageId">
            <span class="text-text-dim/70">引用</span> ·
            <RouterLink
              :to="{ name: 'wechat-detail', params: { id: msg.quotedMessageId } }"
              class="text-accent font-mono hover:underline"
            >
              #{{ msg.quotedMessageId.slice(-6) }}
            </RouterLink>
          </p>
          <p v-if="msg.replyMessageId">
            <span class="text-text-dim/70">已回复</span> ·
            <RouterLink
              :to="{ name: 'wechat-detail', params: { id: msg.replyMessageId } }"
              class="text-success font-mono hover:underline"
            >
              #{{ msg.replyMessageId.slice(-6) }}
            </RouterLink>
          </p>
        </div>
        <div v-if="msg.sendStatus" class="pt-1">
          <Badge v-if="msg.sendStatus === 'failed'" variant="danger" dot>
            发送失败{{ msg.error ? ` · ${msg.error}` : '' }}
          </Badge>
          <Badge v-else-if="msg.sendStatus === 'sent'" variant="success" dot>已发送</Badge>
          <Badge v-else-if="msg.sendStatus === 'skipped_offline'" variant="warning" dot>
            离线跳过
          </Badge>
          <Badge v-else>{{ msg.sendStatus }}</Badge>
        </div>
      </header>

      <section
        v-if="msg.text"
        class="p-5 bg-surface/40 border border-border/50 rounded-xl"
      >
        <pre class="text-sm text-text whitespace-pre-wrap font-sans leading-relaxed">{{ msg.text }}</pre>
      </section>

      <section
        v-if="msg.direction === 'inbound' && msg.replyMessageId && wechat.byId(msg.replyMessageId)"
        class="p-5 bg-success/5 border border-success/20 rounded-xl space-y-2"
      >
        <div class="flex items-center gap-2 text-xs font-semibold text-success uppercase tracking-wider">
          ↳ 已回复
          <RouterLink
            :to="{ name: 'wechat-detail', params: { id: msg.replyMessageId } }"
            class="text-success/80 font-mono hover:underline ml-1"
          >
            #{{ msg.replyMessageId.slice(-6) }}
          </RouterLink>
        </div>
        <pre class="text-sm text-text whitespace-pre-wrap font-sans leading-relaxed">{{ wechat.byId(msg.replyMessageId)!.text }}</pre>
      </section>

      <section
        v-if="msg.media && msg.media.length"
        class="p-4 bg-surface-2/30 border border-border/40 rounded-xl space-y-2"
      >
        <h3 class="text-xs font-semibold uppercase tracking-wider text-text-dim flex items-center gap-2">
          <ImageIcon class="w-3.5 h-3.5" />
          媒体附件 · {{ msg.media.length }} 项
        </h3>
        <ul class="text-xs space-y-1">
          <li
            v-for="(ref, i) in msg.media"
            :key="i"
            class="flex items-center gap-2 font-mono text-text-dim"
          >
            <Badge variant="accent">{{ ref.kind }}</Badge>
            <span class="truncate">{{ ref.localPath }}</span>
            <span v-if="ref.sizeBytes" class="shrink-0">{{ (ref.sizeBytes / 1024).toFixed(1) }} KB</span>
          </li>
        </ul>
      </section>

      <section
        v-if="msg.classification"
        class="p-4 bg-accent/5 border border-accent/20 rounded-xl space-y-2"
      >
        <h3 class="text-xs font-semibold uppercase tracking-wider text-accent flex items-center gap-2">
          <Brain class="w-3.5 h-3.5" />
          LLM 分类结果
        </h3>
        <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          <div>
            <span class="text-text-dim">紧急度</span> ·
            <span class="text-text font-semibold">{{ msg.classification.urgency }}</span>
          </div>
          <div>
            <span class="text-text-dim">类型</span> ·
            <span class="text-text font-semibold">{{ msg.classification.taskType }}</span>
          </div>
          <div>
            <span class="text-text-dim">项目</span> ·
            <span class="text-text font-semibold">{{ msg.classification.projectHint ?? '—' }}</span>
          </div>
          <div>
            <span class="text-text-dim">标题</span> ·
            <span class="text-text font-semibold">{{ msg.classification.title }}</span>
          </div>
        </div>
        <div class="pt-1 text-xs">
          <p class="text-text-dim">判断依据</p>
          <p class="text-text/80 mt-0.5 italic leading-relaxed">{{ msg.classification.reasoning }}</p>
        </div>
      </section>
    </article>
    <div v-else class="py-12 text-center text-sm text-text-dim">消息不存在</div>
  </div>
</template>
