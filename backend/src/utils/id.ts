import { nanoid } from 'nanoid'

export function newId(prefix = ''): string {
  return prefix ? `${prefix}_${nanoid(10)}` : nanoid(10)
}

export const ID_PREFIX = {
  task: 'task',
  project: 'project',
  email: 'em',
  audit: 'a',
  turn: 'turn',
  screenshot: 'shot',
  session: 'session',
} as const
