import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Settings } from '@cc-station/shared-types'
import { api } from '@/api/client'

const FALLBACK: Settings = {
  email: {
    station: {
      displayName: '',
      address: '',
      smtpHost: '',
      smtpPort: 587,
      smtpPassword: '',
      imapHost: '',
      imapPort: 993,
      imapPassword: '',
      pollIntervalSeconds: 30,
    },
    user: { displayName: '', address: '' },
    replyToken: '',
  },
  security: {
    dangerousKeywords: [],
    maxLoginAttempts: 5,
    sessionLifetimeHours: 24,
    bindHost: '127.0.0.1',
  },
  behavior: {
    maxConcurrentJobs: 3,
    taskTimeoutMinutes: 30,
    debounceSeconds: 180,
    digestWindowMinutes: 5,
    projectScanIntervalSeconds: 300,
  },
  system: { version: '0.3.1', dataDir: '~/.claude/station', autoStart: true },
  wechat: {
    enabled: false,
    station: { botNickname: 'Claude Station', storageDir: '~/.wechatbot', logLevel: 'info' },
    user: { displayName: '', wxUserId: '' },
    allowedWxIds: [],
    loginStatus: 'logged_out',
  },
}

export const useSettingsStore = defineStore('settings', () => {
  const data = ref<Settings>(FALLBACK)
  const loaded = ref(false)

  async function load() {
    data.value = await api.get<Settings>('/settings')
    loaded.value = true
  }

  async function update(patch: Parameters<typeof api.patch>[1]) {
    data.value = await api.patch<Settings>('/settings', patch)
  }

  async function reset() {
    // 后端无 reset 端点;清空关键字段走 update 方式或让用户手动
    data.value = FALLBACK
  }

  return { data, loaded, load, update, reset }
})
