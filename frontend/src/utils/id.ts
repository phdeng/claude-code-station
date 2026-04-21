import { nanoid } from 'nanoid/non-secure'

export function newId(prefix = ''): string {
  return prefix ? `${prefix}_${nanoid(10)}` : nanoid(10)
}
