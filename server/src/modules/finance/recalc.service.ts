import { and, eq, isNull } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client'
import {
  expenses,
  fifoAllocations,
  financialEntries,
  inventoryLots,
  marketplaceAccounts,
  saleReturns,
  sales,
} from '../../db/schema'
import { computeFifo } from '../inventory/domain/fifo'
import { buildAccountExpenseEntries, buildLedgerEntries } from './domain/ledger'

export const recalculateAccountExpenses = (tx: DbOrTx): void => {
  const accountExpenses = tx
    .select({ expense: expenses, marketplaceId: marketplaceAccounts.marketplaceId })
    .from(expenses)
    .leftJoin(marketplaceAccounts, eq(marketplaceAccounts.id, expenses.accountId))
    .where(and(isNull(expenses.productId), isNull(expenses.saleId), eq(expenses.status, 'active')))
    .all()

  tx.delete(financialEntries)
    .where(and(isNull(financialEntries.productId), eq(financialEntries.sourceType, 'expense')))
    .run()

  const entries = buildAccountExpenseEntries(
    accountExpenses.map(({ expense, marketplaceId }) => ({
      id: expense.id,
      saleId: null,
      date: expense.occurredAt,
      amount: expense.amount,
      categoryCode: expense.categoryCode,
      accountId: expense.accountId,
      marketplaceId,
    })),
  )
  if (entries.length > 0) tx.insert(financialEntries).values(entries).run()
}

export const recalculateProduct = (tx: DbOrTx, productId: number): void => {
  const lots = tx.select().from(inventoryLots).where(eq(inventoryLots.productId, productId)).all()
  const productSales = tx
    .select({ sale: sales, marketplaceId: marketplaceAccounts.marketplaceId })
    .from(sales)
    .innerJoin(marketplaceAccounts, eq(marketplaceAccounts.id, sales.accountId))
    .where(and(eq(sales.productId, productId), eq(sales.status, 'active')))
    .all()
  const activeSaleIds = new Set(productSales.map((row) => row.sale.id))
  const productReturns = tx
    .select()
    .from(saleReturns)
    .where(and(eq(saleReturns.productId, productId), eq(saleReturns.status, 'active')))
    .all()
    .filter((item) => item.saleId !== null && activeSaleIds.has(item.saleId))
  const productExpenses = tx
    .select({ expense: expenses, marketplaceId: marketplaceAccounts.marketplaceId })
    .from(expenses)
    .leftJoin(marketplaceAccounts, eq(marketplaceAccounts.id, expenses.accountId))
    .where(and(eq(expenses.productId, productId), eq(expenses.status, 'active')))
    .all()
    .filter(({ expense }) => expense.saleId === null || activeSaleIds.has(expense.saleId))

  tx.delete(fifoAllocations).where(eq(fifoAllocations.productId, productId)).run()
  tx.delete(financialEntries).where(eq(financialEntries.productId, productId)).run()

  const fifo = computeFifo(
    lots.map((item) => ({
      id: item.id,
      receivedAt: item.receivedAt,
      quantity: item.quantity,
      unitCost: item.unitCost,
    })),
    [
      ...productSales.map((row) => ({
        kind: 'sale' as const,
        id: row.sale.id,
        date: row.sale.soldAt,
        quantity: row.sale.quantity,
        order: row.sale.id,
      })),
      ...productReturns.flatMap((item) =>
        item.saleId === null
          ? []
          : [
              {
                kind: 'return' as const,
                id: item.id,
                saleId: item.saleId,
                date: item.returnedAt,
                quantity: item.quantity,
                restock: item.restock,
                order: item.id,
              },
            ],
      ),
    ],
  )

  const inserted =
    fifo.allocations.length === 0
      ? []
      : tx
          .insert(fifoAllocations)
          .values(
            fifo.allocations.map((item) => ({
              productId,
              lotId: item.lotId,
              saleId: item.saleId,
              returnId: item.returnId,
              quantity: item.quantity,
              unitCost: item.unitCost,
              allocatedAt: item.date,
              isEstimated: item.isEstimated,
            })),
          )
          .returning()
          .all()

  const marketplaceBySale = new Map(productSales.map((row) => [row.sale.id, row.marketplaceId]))
  const entries = buildLedgerEntries({
    productId,
    sales: productSales.map((row) => ({
      id: row.sale.id,
      date: row.sale.soldAt,
      revenue: row.sale.quantity * row.sale.unitPrice,
      accountId: row.sale.accountId,
      marketplaceId: row.marketplaceId,
    })),
    returns: productReturns.flatMap((item) =>
      item.saleId === null
        ? []
        : [{ id: item.id, saleId: item.saleId, date: item.returnedAt, refundAmount: item.refundAmount }],
    ),
    expenses: productExpenses.map(({ expense: item, marketplaceId }) => ({
      id: item.id,
      saleId: item.saleId,
      date: item.occurredAt,
      amount: item.amount,
      categoryCode: item.categoryCode,
      accountId: item.accountId,
      marketplaceId: item.saleId === null ? marketplaceId : (marketplaceBySale.get(item.saleId) ?? marketplaceId),
    })),
    allocations: inserted.map((row, index) => {
      const source = fifo.allocations[index]
      if (!source) throw new Error('Не совпало число FIFO-списаний')
      return { ...source, id: row.id }
    }),
  })

  if (entries.length > 0) tx.insert(financialEntries).values(entries).run()
}
