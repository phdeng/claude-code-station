import { useToastsStore, type ToastOptions } from '@/stores/toasts'

export function useToast() {
  const store = useToastsStore()
  return {
    info: (title: string, opts: ToastOptions = {}) => store.push(title, { ...opts, variant: 'info' }),
    success: (title: string, opts: ToastOptions = {}) => store.push(title, { ...opts, variant: 'success' }),
    warning: (title: string, opts: ToastOptions = {}) => store.push(title, { ...opts, variant: 'warning' }),
    danger: (title: string, opts: ToastOptions = {}) => store.push(title, { ...opts, variant: 'danger' }),
    dismiss: store.dismiss,
  }
}
