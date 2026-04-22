export type TaskStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled'
export type TaskUrgency = 'urgent' | 'normal'
export type TaskSource = 'ui' | 'email' | 'rerun' | 'wechat'
export type NotifyChannel = 'email' | 'wechat' | 'both' | 'none'

export const TASK_STATUSES: TaskStatus[] = ['pending', 'running', 'done', 'failed']

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: '待办',
  running: '执行中',
  done: '已完成',
  failed: '已失败',
  cancelled: '已取消',
}

export interface TaskLog {
  id: string
  stream: 'stdout' | 'stderr'
  content: string
  createdAt: number
}

export interface TaskTurn {
  id: string
  text: string
  screenshots?: string[]
  createdAt: number
}

export interface Task {
  id: string
  title: string
  prompt: string
  projectId: string
  status: TaskStatus
  urgency: TaskUrgency
  source: TaskSource
  parentTaskId?: string
  sourceEmailId?: string
  sourceWechatMessageId?: string
  notifyChannel?: NotifyChannel
  startedAt?: number
  completedAt?: number
  exitCode?: number
  error?: string
  logs: TaskLog[]
  turns: TaskTurn[]
  createdAt: number
  updatedAt: number
  deletedAt?: number
}
