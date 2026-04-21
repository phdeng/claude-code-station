import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'

export interface SpawnClaudeOptions {
  prompt: string
  cwd: string
  taskId: string
  timeoutMs: number
  env?: Record<string, string>
  onStdout?: (chunk: string) => void
  onStderr?: (chunk: string) => void
}

export interface SpawnResult {
  exitCode: number
  killed: boolean
  durationMs: number
}

export interface ClaudeSpawner {
  run(options: SpawnClaudeOptions): Promise<SpawnResult>
  /** 用于 cancel 场景:store Worker 已知 pid */
  kill(child: ChildProcess, signal?: NodeJS.Signals): void
}

export function createRealClaudeSpawner(binPath: string): ClaudeSpawner {
  return {
    run(options) {
      if (!binPath) throw new Error('CLAUDE_BIN 未配置;请在 .env 里指定 claude CLI 路径')
      if (!existsSync(options.cwd)) throw new Error(`cwd 不存在: ${options.cwd}`)

      const start = Date.now()
      return new Promise<SpawnResult>((resolve) => {
        const child = spawn(
          binPath,
          ['-p', options.prompt, '--permission-mode', 'bypassPermissions'],
          {
            cwd: options.cwd,
            env: {
              ...process.env,
              STATION_TASK_ID: options.taskId,
              ...(options.env ?? {}),
            },
            detached: true,
            // stdin ignore:避免 claude CLI 等 3 秒的 "no stdin data" warning
            stdio: ['ignore', 'pipe', 'pipe'],
          },
        )

        let killed = false
        const timer = setTimeout(() => {
          killed = true
          try {
            process.kill(-child.pid!, 'SIGTERM')
            setTimeout(() => {
              try {
                process.kill(-child.pid!, 'SIGKILL')
              } catch {
                /* already dead */
              }
            }, 5000).unref()
          } catch {
            /* already dead */
          }
        }, options.timeoutMs)

        child.stdout?.on('data', (buf: Buffer) => options.onStdout?.(buf.toString()))
        child.stderr?.on('data', (buf: Buffer) => options.onStderr?.(buf.toString()))

        child.on('exit', (code) => {
          clearTimeout(timer)
          resolve({ exitCode: code ?? -1, killed, durationMs: Date.now() - start })
        })
        child.on('error', (err) => {
          clearTimeout(timer)
          options.onStderr?.(String(err))
          resolve({ exitCode: -1, killed: false, durationMs: Date.now() - start })
        })
      })
    },
    kill(child, signal = 'SIGTERM') {
      try {
        if (child.pid) process.kill(-child.pid, signal)
      } catch {
        /* already dead */
      }
    },
  }
}
