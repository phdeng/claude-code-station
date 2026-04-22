import { getDb } from '../db'
import { ProjectsRepo } from './projects'
import { TasksRepo } from './tasks'
import { EmailsRepo } from './emails'
import { TurnsRepo } from './turns'
import { ScreenshotsRepo } from './screenshots'
import { TaskLogsRepo } from './taskLogs'
import { SettingsRepo } from './settings'
import { AuditRepo } from './audit'
import { AuthRepo } from './auth'
import { WechatMessagesRepo } from './wechatMessages'

export interface Repositories {
  projects: ProjectsRepo
  tasks: TasksRepo
  emails: EmailsRepo
  turns: TurnsRepo
  screenshots: ScreenshotsRepo
  taskLogs: TaskLogsRepo
  settings: SettingsRepo
  audit: AuditRepo
  auth: AuthRepo
  wechatMessages: WechatMessagesRepo
}

export function createRepositories(): Repositories {
  const db = getDb()
  return {
    projects: new ProjectsRepo(db),
    tasks: new TasksRepo(db),
    emails: new EmailsRepo(db),
    turns: new TurnsRepo(db),
    screenshots: new ScreenshotsRepo(db),
    taskLogs: new TaskLogsRepo(db),
    settings: new SettingsRepo(db),
    audit: new AuditRepo(db),
    auth: new AuthRepo(db),
    wechatMessages: new WechatMessagesRepo(db),
  }
}

export * from './projects'
export * from './tasks'
export * from './emails'
export * from './turns'
export * from './screenshots'
export * from './taskLogs'
export * from './settings'
export * from './audit'
export * from './auth'
export * from './wechatMessages'
