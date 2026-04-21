import { promises as fs } from 'node:fs'
import { resolve, normalize } from 'node:path'
import { homedir } from 'node:os'

/**
 * 展开 ~ / $HOME / %USERPROFILE% 占位符,并返回绝对路径。
 */
export function expandHome(p: string): string {
  if (!p) return p
  if (p.startsWith('~')) return resolve(homedir(), p.slice(1).replace(/^\//, ''))
  if (p.includes('$HOME')) return p.replace('$HOME', homedir())
  if (p.includes('%USERPROFILE%')) return p.replace('%USERPROFILE%', homedir())
  return p
}

export async function readJsonIfExists<T>(path: string): Promise<T | undefined> {
  try {
    const text = await fs.readFile(expandHome(path), 'utf8')
    return JSON.parse(text) as T
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return undefined
    throw err
  }
}

export async function writeJson(path: string, data: unknown): Promise<void> {
  const absolute = expandHome(path)
  await fs.mkdir(require('node:path').dirname(absolute), { recursive: true })
  await fs.writeFile(absolute, JSON.stringify(data, null, 2) + '\n', 'utf8')
}

export function safeJoin(base: string, ...parts: string[]): string {
  const joined = normalize(resolve(base, ...parts))
  const baseResolved = resolve(base)
  if (!joined.startsWith(baseResolved)) {
    throw new Error(`路径越界:${joined} 不在 ${baseResolved} 下`)
  }
  return joined
}
