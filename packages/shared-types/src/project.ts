export type ProjectStatus = 'active' | 'missing' | 'path_unresolved'

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: '活跃',
  missing: '目录不存在',
  path_unresolved: '路径未解析',
}

export interface Project {
  id: string
  name: string
  path: string
  claudeProjectDir: string
  status: ProjectStatus
  color: string
  tags: string[]
  description?: string
  sessionCount: number
  lastClaudeActivityAt?: number
  workerEnabled: boolean
  integrationEnabled: boolean
  integrationVersion?: string
  integrationInstalledAt?: number
  discoveredAt: number
  updatedAt: number
}
