import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { getDb, resetDb } from './index'
import { createRepositories } from '../repositories'
import { newId } from '../utils/id'
import type { Project, Task } from '@cc-station/shared-types'

describe('db layer · migrations + repositories', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test'
    resetDb()
  })
  afterEach(() => resetDb())

  it('runs migrations on fresh in-memory db', () => {
    const db = getDb()
    const tables = db
      .prepare<[], { name: string }>(
        `SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`,
      )
      .all()
      .map((r) => r.name)
    expect(tables).toEqual(
      expect.arrayContaining([
        'projects',
        'tasks',
        'turns',
        'screenshots',
        'emails',
        'task_logs',
        'settings',
        'audit_log',
        'auth_sessions',
        '_migrations',
      ]),
    )
  })

  it('projects CRUD', () => {
    const { projects } = createRepositories()
    const now = Date.now()
    const p: Project = {
      id: newId('project'),
      name: 'my-app',
      path: '/tmp/my-app',
      claudeProjectDir: '-tmp-my-app',
      status: 'active',
      color: '#3b82f6',
      tags: ['web'],
      sessionCount: 5,
      workerEnabled: true,
      integrationEnabled: false,
      discoveredAt: now,
      updatedAt: now,
    }
    projects.insert(p)
    const found = projects.findById(p.id)
    expect(found?.name).toBe('my-app')
    expect(found?.tags).toEqual(['web'])
    const updated = projects.update(p.id, { integrationEnabled: true })
    expect(updated?.integrationEnabled).toBe(true)
  })

  it('tasks insert + claim + status transitions + recovery', () => {
    const { projects, tasks } = createRepositories()
    const now = Date.now()
    const project: Project = {
      id: newId('project'),
      name: 'mock',
      path: '/tmp/mock',
      claudeProjectDir: '-tmp-mock',
      status: 'active',
      color: '#000',
      tags: [],
      sessionCount: 0,
      workerEnabled: true,
      integrationEnabled: false,
      discoveredAt: now,
      updatedAt: now,
    }
    projects.insert(project)

    const t1: Task = {
      id: newId('task'),
      title: 'urgent fix',
      prompt: 'fix it',
      projectId: project.id,
      status: 'pending',
      urgency: 'urgent',
      source: 'ui',
      logs: [],
      turns: [],
      createdAt: now,
      updatedAt: now,
    }
    const t2: Task = { ...t1, id: newId('task'), title: 'normal work', urgency: 'normal' }
    tasks.insert(t1)
    tasks.insert(t2)

    // urgent 先被取
    const next = tasks.nextPending(project.id)
    expect(next?.id).toBe(t1.id)

    // 占坑原子性
    expect(tasks.claim(t1.id, 123)).toBe(true)
    expect(tasks.claim(t1.id, 123)).toBe(false) // 已经 running,不能再占

    // 崩溃恢复
    const recovered = tasks.recoverRunningTasks()
    expect(recovered).toBe(1)
    const after = tasks.findById(t1.id)
    expect(after?.status).toBe('failed')
    expect(after?.error).toBe('station_restarted')
  })

  it('emails outbound CHECK constraint enforces project + task', () => {
    const { emails, projects, tasks } = createRepositories()
    const now = Date.now()

    // outbound 没 project/task → CHECK 失败
    expect(() =>
      emails.insert({
        id: newId('em'),
        direction: 'outbound',
        fromAddr: 'a@b.com',
        toAddr: 'c@d.com',
        subject: 'hi',
        bodyText: 'hi',
        createdAt: now,
      }),
    ).toThrow()

    // inbound 则允许空关联
    expect(() =>
      emails.insert({
        id: newId('em'),
        direction: 'inbound',
        fromAddr: 'u@p.com',
        toAddr: 's@b.com',
        subject: 'incoming',
        bodyText: 'body',
        createdAt: now,
      }),
    ).not.toThrow()

    // outbound + projectId + taskId 正常
    const p: Project = {
      id: newId('project'),
      name: 'x',
      path: '/x',
      claudeProjectDir: '-x',
      status: 'active',
      color: '#0',
      tags: [],
      sessionCount: 0,
      workerEnabled: true,
      integrationEnabled: false,
      discoveredAt: now,
      updatedAt: now,
    }
    projects.insert(p)
    const t: Task = {
      id: newId('task'),
      title: 't',
      prompt: 'p',
      projectId: p.id,
      status: 'done',
      urgency: 'normal',
      source: 'ui',
      logs: [],
      turns: [],
      createdAt: now,
      updatedAt: now,
    }
    tasks.insert(t)
    expect(() =>
      emails.insert({
        id: newId('em'),
        direction: 'outbound',
        projectId: p.id,
        taskId: t.id,
        fromAddr: 's@b.com',
        toAddr: 'u@p.com',
        subject: 'done',
        bodyText: 'ok',
        createdAt: now,
      }),
    ).not.toThrow()

    // outbound + digestTaskIds 也 OK
    expect(() =>
      emails.insert({
        id: newId('em'),
        direction: 'outbound',
        projectId: p.id,
        digestTaskIds: [t.id],
        fromAddr: 's@b.com',
        toAddr: 'u@p.com',
        subject: 'digest',
        bodyText: 'summary',
        createdAt: now,
      }),
    ).not.toThrow()
  })
})
