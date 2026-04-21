import Database, { type Database as DB } from 'better-sqlite3'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { config } from '../config'
import { runMigrations } from './migrate'

let instance: DB | null = null

export function getDb(): DB {
  if (instance) return instance

  const dbPath =
    process.env.NODE_ENV === 'test'
      ? ':memory:'
      : resolve(config.dataDir, 'station.db')

  if (dbPath !== ':memory:') {
    const dir = dirname(dbPath)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  }

  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('synchronous = NORMAL')

  runMigrations(db)
  instance = db
  return db
}

/** 测试用:重置单例,下次 getDb() 会新建 :memory: 连接 */
export function resetDb() {
  if (instance) {
    instance.close()
    instance = null
  }
}
