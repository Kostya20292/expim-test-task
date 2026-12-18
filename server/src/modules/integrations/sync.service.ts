import { and, eq, isNull, like, or } from 'drizzle-orm'
import type { MarketplaceCode, SyncRun } from '@expim/shared'
import type { AppDb, DbTx } from '../../db/client'
import {
  expenses,
  marketplaceAccounts,
  marketplaceFeeMappings,
  marketplaceListings,
  marketplaces,
  rawPayloads,
  saleReturns,
  sales,
  syncRuns,
} from '../../db/schema'
import { recalculateAccountExpenses, recalculateProduct } from '../finance/recalc.service'
import { AppError } from '../../shared/errors'
import { payloadHash } from '../../shared/hash'
import { queryAll } from '../../shared/sql'
import { ozonAdapter } from './adapters/ozon'
import { wbAdapter } from './adapters/wb'
import type {
  MarketplaceAdapter,
  NormalizedAccountExpenses,
  NormalizedExpense,
  NormalizedReturn,
  NormalizedSale,
} from './types'

const adapters: Record<MarketplaceCode, MarketplaceAdapter> = {
  ozon: ozonAdapter,
  wb: wbAdapter,
}

type OperationChange =
  | { change: 'unchanged' }
  | { change: 'new' | 'changed'; productIds: Array<number | null>; accountExpenses?: boolean }

const requireRow = <T>(row: T | undefined, message: string): T => {
  if (!row) throw new Error(message)
  return row
}

const findAccount = (tx: DbTx, marketplace: MarketplaceCode) => {
  const account = tx
    .select({ id: marketplaceAccounts.id, marketplaceId: marketplaceAccounts.marketplaceId })
    .from(marketplaceAccounts)
    .innerJoin(marketplaces, eq(marketplaces.id, marketplaceAccounts.marketplaceId))
    .where(eq(marketplaces.code, marketplace))
    .get()
  if (!account) throw new AppError(404, 'NOT_FOUND', 'Кабинет площадки не найден')
  return account
}

const categoryOf = (tx: DbTx, marketplaceId: number, externalType: string): string => {
  const mapping = tx
    .select()
    .from(marketplaceFeeMappings)
    .where(
      and(eq(marketplaceFeeMappings.marketplaceId, marketplaceId), eq(marketplaceFeeMappings.externalType, externalType)),
    )
    .get()
  return mapping?.categoryCode ?? 'other'
}

const listingFor = (tx: DbTx, accountId: number, externalProductId: string) => {
  const existing = tx
    .select()
    .from(marketplaceListings)
    .where(and(eq(marketplaceListings.accountId, accountId), eq(marketplaceListings.externalProductId, externalProductId)))
    .get()
  if (existing) return existing
  return requireRow(
    tx
      .insert(marketplaceListings)
      .values({ accountId, productId: null, externalProductId, sellerArticle: null })
      .returning()
      .get(),
    'карточка',
  )
}

const writeExpenses = (
  tx: DbTx,
  input: {
    accountId: number
    productId: number | null
    saleId: number | null
    status: 'active' | 'cancelled'
    syncRunId: number
    hash: string
    marketplaceId: number
    items: NormalizedExpense[]
  },
) => {
  if (input.items.length === 0) return
  const stamp = new Date().toISOString()
  tx.insert(expenses)
    .values(
      input.items.map((item) => ({
        accountId: input.accountId,
        categoryCode: categoryOf(tx, input.marketplaceId, item.externalType),
        productId: input.productId,
        saleId: input.saleId,
        externalId: item.externalId,
        occurredAt: item.date,
        amount: item.amount,
        status: input.status,
        origin: 'api' as const,
        sourceHash: input.hash,
        syncRunId: input.syncRunId,
        createdAt: stamp,
        updatedAt: stamp,
      })),
    )
    .run()
}

const upsertSale = (
  tx: DbTx,
  input: {
    accountId: number
    marketplaceId: number
    syncRunId: number
    hash: string
    sale: NormalizedSale
  },
): OperationChange => {
  const current = tx
    .select()
    .from(sales)
    .where(and(eq(sales.accountId, input.accountId), eq(sales.externalId, input.sale.externalId)))
    .get()
  if (current?.sourceHash === input.hash) return { change: 'unchanged' }

  const listing = listingFor(tx, input.accountId, input.sale.listingExternalId)
  const stamp = new Date().toISOString()
  const values = {
    listingId: listing.id,
    productId: listing.productId,
    soldAt: input.sale.date,
    quantity: input.sale.quantity,
    unitPrice: input.sale.unitPrice,
    status: input.sale.status,
    sourceHash: input.hash,
    syncRunId: input.syncRunId,
    updatedAt: stamp,
  }
  const saleId = current
    ? current.id
    : requireRow(
        tx
          .insert(sales)
          .values({
            ...values,
            accountId: input.accountId,
            externalId: input.sale.externalId,
            origin: 'api',
            createdAt: stamp,
          })
          .returning()
          .get(),
        'продажа',
      ).id
  if (current) tx.update(sales).set(values).where(eq(sales.id, current.id)).run()
  tx.delete(expenses)
    .where(
      and(
        eq(expenses.saleId, saleId),
        eq(expenses.origin, 'api'),
        or(like(expenses.externalId, `${input.sale.externalId}:%`), eq(expenses.externalId, input.sale.externalId)),
      ),
    )
    .run()
  writeExpenses(tx, {
    accountId: input.accountId,
    productId: listing.productId,
    saleId,
    status: input.sale.status,
    syncRunId: input.syncRunId,
    hash: input.hash,
    marketplaceId: input.marketplaceId,
    items: input.sale.expenses,
  })
  return { change: current ? 'changed' : 'new', productIds: [current?.productId ?? null, listing.productId] }
}

const upsertReturn = (
  tx: DbTx,
  input: {
    accountId: number
    marketplaceId: number
    syncRunId: number
    hash: string
    saleReturn: NormalizedReturn
  },
): OperationChange => {
  const sale = tx
    .select()
    .from(sales)
    .where(and(eq(sales.accountId, input.accountId), eq(sales.externalId, input.saleReturn.saleExternalId)))
    .get()
  if (!sale) throw new Error(`Не найдена продажа ${input.saleReturn.saleExternalId} для возврата`)
  const current = tx
    .select()
    .from(saleReturns)
    .where(and(eq(saleReturns.accountId, input.accountId), eq(saleReturns.externalId, input.saleReturn.externalId)))
    .get()
  if (current?.sourceHash === input.hash) return { change: 'unchanged' }

  const stamp = new Date().toISOString()
  const values = {
    saleId: sale.id,
    productId: sale.productId,
    returnedAt: input.saleReturn.date,
    quantity: input.saleReturn.quantity,
    refundAmount: input.saleReturn.refundAmount,
    restock: input.saleReturn.restock,
    status: 'active' as const,
    sourceHash: input.hash,
    syncRunId: input.syncRunId,
    updatedAt: stamp,
  }
  if (current) tx.update(saleReturns).set(values).where(eq(saleReturns.id, current.id)).run()
  else {
    tx.insert(saleReturns)
      .values({
        ...values,
        accountId: input.accountId,
        externalId: input.saleReturn.externalId,
        origin: 'api',
        createdAt: stamp,
      })
      .run()
  }
  for (const expense of input.saleReturn.expenses) {
    tx.delete(expenses)
      .where(and(eq(expenses.accountId, input.accountId), eq(expenses.externalId, expense.externalId)))
      .run()
  }
  writeExpenses(tx, {
    accountId: input.accountId,
    productId: sale.productId,
    saleId: sale.id,
    status: sale.status === 'cancelled' ? 'cancelled' : 'active',
    syncRunId: input.syncRunId,
    hash: input.hash,
    marketplaceId: input.marketplaceId,
    items: input.saleReturn.expenses,
  })
  return { change: current ? 'changed' : 'new', productIds: [sale.productId, current?.productId ?? null] }
}

const upsertAccountExpenses = (
  tx: DbTx,
  input: {
    accountId: number
    marketplaceId: number
    syncRunId: number
    hash: string
    accountExpenses: NormalizedAccountExpenses
  },
): OperationChange => {
  const recordExpenses = and(
    eq(expenses.accountId, input.accountId),
    isNull(expenses.saleId),
    like(expenses.externalId, `${input.accountExpenses.externalId}:%`),
  )
  const current = tx.select().from(expenses).where(recordExpenses).all()
  if (current.length > 0 && current.every((item) => item.sourceHash === input.hash)) return { change: 'unchanged' }

  tx.delete(expenses).where(recordExpenses).run()
  writeExpenses(tx, {
    accountId: input.accountId,
    productId: null,
    saleId: null,
    status: 'active',
    syncRunId: input.syncRunId,
    hash: input.hash,
    marketplaceId: input.marketplaceId,
    items: input.accountExpenses.expenses,
  })
  return { change: current.length > 0 ? 'changed' : 'new', productIds: [], accountExpenses: true }
}

const operationDate = (operation: ReturnType<MarketplaceAdapter['normalize']>): string => {
  if (operation.kind === 'sale') return operation.sale.date
  if (operation.kind === 'return') return operation.saleReturn.date
  return operation.accountExpenses.date
}

const performSync = (tx: DbTx, marketplace: MarketplaceCode, scenario: 'base' | 'retro'): SyncRun => {
  const adapter = adapters[marketplace]
  const account = findAccount(tx, marketplace)
  const records = adapter.fetch(scenario)
  const startedAt = new Date().toISOString()
  let rowsNew = 0
  let rowsChanged = 0
  let rowsUnchanged = 0
  const affected = new Set<number>()
  let accountExpensesChanged = false
  const dates: string[] = []
  const run = requireRow(
    tx
      .insert(syncRuns)
      .values({
        accountId: account.id,
        stream: 'operations',
        scenario,
        windowFrom: startedAt.slice(0, 10),
        windowTo: startedAt.slice(0, 10),
        status: 'running',
        startedAt,
        rowsFetched: records.length,
        rowsNew: 0,
        rowsChanged: 0,
        rowsUnchanged: 0,
        recalculatedProducts: 0,
      })
      .returning()
      .get(),
    'запуск синхронизации',
  )

  for (const record of records) {
    const hash = payloadHash(record.payload)
    const seen = tx
      .select({ id: rawPayloads.id })
      .from(rawPayloads)
      .where(
        and(
          eq(rawPayloads.accountId, account.id),
          eq(rawPayloads.stream, record.stream),
          eq(rawPayloads.externalId, record.externalId),
          eq(rawPayloads.payloadHash, hash),
        ),
      )
      .get()
    if (!seen) {
      tx.insert(rawPayloads)
        .values({
          syncRunId: run.id,
          accountId: account.id,
          stream: record.stream,
          externalId: record.externalId,
          payload: JSON.stringify(record.payload),
          payloadHash: hash,
          fetchedAt: startedAt,
        })
        .run()
    }
    const operation = adapter.normalize(record)
    dates.push(operationDate(operation))
    const context = { accountId: account.id, marketplaceId: account.marketplaceId, syncRunId: run.id, hash }
    const saved =
      operation.kind === 'sale'
        ? upsertSale(tx, { ...context, sale: operation.sale })
        : operation.kind === 'return'
          ? upsertReturn(tx, { ...context, saleReturn: operation.saleReturn })
          : upsertAccountExpenses(tx, { ...context, accountExpenses: operation.accountExpenses })
    if (saved.change === 'unchanged') {
      rowsUnchanged += 1
      continue
    }
    if (saved.change === 'new') rowsNew += 1
    else rowsChanged += 1
    if (saved.accountExpenses) accountExpensesChanged = true
    for (const productId of saved.productIds) {
      if (productId !== null) affected.add(productId)
    }
  }

  for (const productId of affected) recalculateProduct(tx, productId)
  if (accountExpensesChanged) recalculateAccountExpenses(tx)
  const finishedAt = new Date().toISOString()
  const sortedDates = [...dates].sort()
  tx.update(syncRuns)
    .set({
      status: 'success',
      finishedAt,
      windowFrom: sortedDates[0] ?? startedAt.slice(0, 10),
      windowTo: sortedDates[sortedDates.length - 1] ?? startedAt.slice(0, 10),
      rowsNew,
      rowsChanged,
      rowsUnchanged,
      recalculatedProducts: affected.size,
    })
    .where(eq(syncRuns.id, run.id))
    .run()

  return {
    id: run.id,
    marketplace,
    scenario,
    startedAt,
    finishedAt,
    status: 'success',
    rowsFetched: records.length,
    rowsNew,
    rowsChanged,
    rowsUnchanged,
    recalculatedProducts: affected.size,
    error: null,
  }
}

export const syncMarketplace = (app: AppDb, marketplace: MarketplaceCode, scenario: 'base' | 'retro'): SyncRun => {
  try {
    return app.db.transaction((tx) => performSync(tx, marketplace, scenario))
  } catch (error) {
    if (error instanceof AppError) throw error
    const message = error instanceof Error ? error.message : 'Ошибка синхронизации'
    const account = app.db
      .select({ id: marketplaceAccounts.id })
      .from(marketplaceAccounts)
      .innerJoin(marketplaces, eq(marketplaces.id, marketplaceAccounts.marketplaceId))
      .where(eq(marketplaces.code, marketplace))
      .get()
    if (account) {
      const startedAt = new Date().toISOString()
      app.db
        .insert(syncRuns)
        .values({
          accountId: account.id,
          stream: 'operations',
          scenario,
          windowFrom: startedAt.slice(0, 10),
          windowTo: startedAt.slice(0, 10),
          status: 'failed',
          startedAt,
          finishedAt: startedAt,
          rowsFetched: 0,
          rowsNew: 0,
          rowsChanged: 0,
          rowsUnchanged: 0,
          recalculatedProducts: 0,
          error: message,
        })
        .run()
    }
    throw new AppError(500, 'INTERNAL', message)
  }
}

export const listSyncRuns = (app: AppDb): SyncRun[] =>
  queryAll<{
    id: number
    marketplace: string
    scenario: string
    started_at: string
    finished_at: string | null
    status: string
    rows_fetched: number
    rows_new: number
    rows_changed: number
    rows_unchanged: number
    recalculated_products: number
    error: string | null
  }>(
    app,
    `SELECT sr.id, m.code AS marketplace, sr.scenario, sr.started_at, sr.finished_at, sr.status,
            sr.rows_fetched, sr.rows_new, sr.rows_changed, sr.rows_unchanged, sr.recalculated_products, sr.error
     FROM sync_runs sr
     JOIN marketplace_accounts a ON a.id = sr.account_id
     JOIN marketplaces m ON m.id = a.marketplace_id
     ORDER BY sr.id DESC
     LIMIT 50`,
  ).map((row) => ({
    id: row.id,
    marketplace: row.marketplace === 'wb' ? 'wb' : 'ozon',
    scenario: row.scenario,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status,
    rowsFetched: row.rows_fetched,
    rowsNew: row.rows_new,
    rowsChanged: row.rows_changed,
    rowsUnchanged: row.rows_unchanged,
    recalculatedProducts: row.recalculated_products,
    error: row.error,
  }))
