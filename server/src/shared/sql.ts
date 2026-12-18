import type { Database } from 'better-sqlite3'
import type { AppDb } from '../db/client'

type Params = Record<string, string | number | null>

export const queryAll = <T>(app: AppDb, statement: string, params: Params = {}): T[] =>
  app.sqlite.prepare(statement).all(params) as T[]

export const queryOne = <T>(app: AppDb, statement: string, params: Params = {}): T | undefined =>
  app.sqlite.prepare(statement).get(params) as T | undefined

export const runSql = (sqlite: Database, statement: string): void => {
  sqlite.exec(statement)
}
