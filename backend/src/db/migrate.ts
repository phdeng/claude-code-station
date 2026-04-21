import type { Database } from 'better-sqlite3'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS_DIR = resolve(__dirname, 'migrations')

export function runMigrations(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `)

  const applied = new Set<string>(
    db.prepare<[], { version: string }>(`SELECT version FROM _migrations`).all().map((r) => r.version),
  )

  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
  const insertApplied = db.prepare(`INSERT INTO _migrations (version, applied_at) VALUES (?, ?)`)

  for (const file of files) {
    const version = file.replace(/\.sql$/, '')
    if (applied.has(version)) continue
    const sql = readFileSync(resolve(MIGRATIONS_DIR, file), 'utf8')
    const tx = db.transaction(() => {
      db.exec(sql)
      insertApplied.run(version, Date.now())
    })
    tx()
  }
}
