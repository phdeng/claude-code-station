#!/usr/bin/env node
/**
 * claude-station CLI · start/stop/status/logs/restart(跨平台 daemon)。
 *
 * 实现策略(Unix):
 *   start: spawn `node dist/cli.js --foreground`(detached + unref)记录 pid 和 log;
 *   stop: 读 pid,SIGTERM 优雅退出(10s 超时 SIGKILL);
 *   status: 读 pid 并 process.kill(pid, 0) 检测存活;
 *   logs: tail -f 或 read file;
 *
 * Windows 实现类似,用 DETACHED_PROCESS 标志。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, openSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { bootstrap } from './app'
import { config } from './config'

const LOCK_FILE = resolve(config.dataDir, 'station.lock')
const LOG_FILE = resolve(config.dataDir, 'station.log')

function ensureDataDir() {
  const dir = dirname(LOCK_FILE)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

function readPid(): number | null {
  try {
    const pid = Number(readFileSync(LOCK_FILE, 'utf8').trim())
    return Number.isFinite(pid) ? pid : null
  } catch {
    return null
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function cmdStart(foreground: boolean) {
  ensureDataDir()
  const existing = readPid()
  if (existing && isAlive(existing)) {
    console.error(`Station 已在运行 · pid=${existing}`)
    process.exit(1)
  }

  if (foreground) {
    const { app } = await bootstrap()
    await app.listen({ port: config.port, host: config.bindHost })
    writeFileSync(LOCK_FILE, String(process.pid))
    console.log(`🚀 claude-station (foreground) · pid=${process.pid} · http://${config.bindHost}:${config.port}`)
    // 优雅退出 · 清 pid
    const cleanup = () => {
      try {
        if (readPid() === process.pid) writeFileSync(LOCK_FILE, '')
      } catch {
        /* ignore */
      }
      process.exit(0)
    }
    process.on('SIGTERM', cleanup)
    process.on('SIGINT', cleanup)
    return
  }

  // Daemon 模式:spawn foreground 子进程,detach 后父进程退出
  const entry = process.argv[1]!
  const out = openSync(LOG_FILE, 'a')
  const child = spawn(process.execPath, [entry, '--foreground'], {
    detached: true,
    stdio: ['ignore', out, out],
    env: { ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'production' },
  })
  child.unref()
  writeFileSync(LOCK_FILE, String(child.pid))
  appendFileSync(LOG_FILE, `\n--- started at ${new Date().toISOString()} pid=${child.pid} ---\n`)
  console.log(`🚀 claude-station started · pid=${child.pid} · logs: ${LOG_FILE}`)
}

async function cmdStop() {
  const pid = readPid()
  if (!pid || !isAlive(pid)) {
    console.log('Station 未运行')
    return
  }
  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    /* ignore */
  }
  // 等最多 10s,之后 SIGKILL
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline && isAlive(pid)) {
    await sleep(200)
  }
  if (isAlive(pid)) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      /* ignore */
    }
  }
  writeFileSync(LOCK_FILE, '')
  console.log(`✋ claude-station stopped (pid=${pid})`)
}

async function cmdStatus() {
  const pid = readPid()
  if (!pid) {
    console.log('Station 未运行')
    return
  }
  if (!isAlive(pid)) {
    console.log(`陈旧 pid 文件(pid=${pid} 已不存在)— 运行 stop 清理`)
    return
  }
  console.log(`🟢 Station 运行中 · pid=${pid} · port=${config.port} · data=${config.dataDir}`)
}

async function cmdLogs(follow: boolean) {
  if (!existsSync(LOG_FILE)) {
    console.log('暂无日志')
    return
  }
  if (follow) {
    // 简易 follow:spawn tail -f
    const tail = spawn('tail', ['-f', LOG_FILE], { stdio: 'inherit' })
    process.on('SIGINT', () => tail.kill())
    return new Promise<void>((resolve) => tail.on('exit', () => resolve()))
  }
  console.log(readFileSync(LOG_FILE, 'utf8'))
}

async function cmdRestart() {
  await cmdStop()
  await sleep(500)
  await cmdStart(false)
}

function help() {
  console.log(`claude-station v${config.version}

用法:
  claude-station start              后台启动
  claude-station start --foreground 前台启动(不 detach,终端可见日志)
  claude-station stop               优雅停止(SIGTERM + 10s 后 SIGKILL)
  claude-station status             查看运行状态
  claude-station restart            重启
  claude-station logs               打印日志文件
  claude-station logs --follow      tail -f 日志
  claude-station version            打印版本
  claude-station help               此帮助

环境变量见项目根 .env.example。默认绑定 ${config.bindHost}:${config.port}。
`)
}

async function main() {
  const cmd = process.argv[2] ?? 'help'
  const foreground = process.argv.includes('--foreground')
  const follow = process.argv.includes('--follow')

  switch (cmd) {
    case 'start':
      await cmdStart(foreground)
      break
    case '--foreground':
      await cmdStart(true)
      break
    case 'stop':
      await cmdStop()
      break
    case 'status':
      await cmdStatus()
      break
    case 'restart':
      await cmdRestart()
      break
    case 'logs':
      await cmdLogs(follow)
      break
    case 'version':
    case '--version':
    case '-v':
      console.log(`claude-station v${config.version}`)
      break
    case 'help':
    case '--help':
    case '-h':
      help()
      break
    default:
      console.error(`未知命令: ${cmd}`)
      help()
      process.exit(2)
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

void main()
