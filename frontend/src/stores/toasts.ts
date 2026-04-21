import { defineStore } from 'pinia'
import { ref } from 'vue'
import { newId } from '@/utils/id'

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: string
  variant: ToastVariant
  title: string
  description?: string
  action?: ToastAction
  duration: number
  createdAt: number
}

export interface ToastOptions {
  variant?: ToastVariant
  description?: string
  action?: ToastAction
  duration?: number
}

export const useToastsStore = defineStore('toasts', () => {
  const items = ref<Toast[]>([])

  function push(title: string, options: ToastOptions = {}): string {
    const id = newId('t')
    const toast: Toast = {
      id,
      title,
      variant: options.variant ?? 'info',
      description: options.description,
      action: options.action,
      duration: options.duration ?? 4000,
      createdAt: Date.now(),
    }
    items.value = [...items.value, toast]
    if (toast.duration > 0) {
      window.setTimeout(() => dismiss(id), toast.duration)
    }
    return id
  }

  function dismiss(id: string) {
    items.value = items.value.filter((t) => t.id !== id)
  }

  function clear() {
    items.value = []
  }

  return { items, push, dismiss, clear }
})
