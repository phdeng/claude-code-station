import { logger } from './logger'
import type { ClaudeSpawner, SpawnResult } from './spawnClaude'

/**
 * Mock Claude:
 * - 不真的起子进程,用 setTimeout 模拟 2-4 秒执行
 * - 输出几行 fake stdout(含 [PROGRESS] 标记)
 * - 随机 95% 成功,5% 失败(便于看到失败路径)
 */
export function createMockClaudeSpawner(): ClaudeSpawner {
  return {
    async run(options): Promise<SpawnResult> {
      const start = Date.now()
      logger.info({ taskId: options.taskId, cwd: options.cwd }, '[mock-claude] spawn')

      options.onStdout?.('[PROGRESS: starting]\n')
      await sleep(500)
      options.onStdout?.(`[PROGRESS: reading files in ${options.cwd}]\n`)
      await sleep(700)
      options.onStdout?.(`[PROGRESS: processing "${options.prompt.slice(0, 40)}..."]\n`)
      await sleep(800)

      const willFail = Math.random() < 0.05
      if (willFail) {
        options.onStderr?.('[mock-claude] simulated failure: exit 1\n')
        return { exitCode: 1, killed: false, durationMs: Date.now() - start }
      }

      options.onStdout?.('[PROGRESS: completed]\n')
      options.onStdout?.('Task done (mock). No real files were modified.\n')
      return { exitCode: 0, killed: false, durationMs: Date.now() - start }
    },
    kill() {
      // noop
    },
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}
