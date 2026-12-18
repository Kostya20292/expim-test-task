import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import * as schema from './schema'

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url))

export const createDb = (filename: string) => {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true })
  const sqlite = new Database(filename)
  sqlite.pragma('foreign_keys = ON')
  if (filename !== ':memory:') sqlite.pragma('journal_mode = WAL')
  const db = drizzle(sqlite, { schema })
  migrate(db, { migrationsFolder })
  return { sqlite, db }
}

export type AppDb = ReturnType<typeof createDb>
export type Db = AppDb['db']
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0]
export type DbOrTx = Db | DbTx
