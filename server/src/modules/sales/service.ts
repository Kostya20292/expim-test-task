import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { calcMarginPct, type CreateSaleInput, type MarketplaceCode, type Origin, type SaleDetails, type SaleItem } from '@expim/shared'
import type { AppDb, DbTx } from '../../db/client'
import { expenses, marketplaceAccounts, marketplaces, saleReturns, sales } from '../../db/schema'
import { AppError } from '../../shared/errors'
import { queryAll, queryOne } from '../../shared/sql'
import { recalculateProduct } from '../finance/recalc.service'

type SaleRow = {
  id: number
  date: string
  marketplace_code: string
  marketplace_name: string
  product_id: number | null
  product_sku: string | null
  product_name: string | null
  unmapped_article: string | null
  quantity: number
  unit_price: number
  status: 'active' | 'cancelled'
  origin: Origin
  revenue: number
  cogs: number
  expenses: number
  refunds: number
  profit: number
  has_shortage: number
}

const saleSelect = `
SELECT
  s.id,
  s.sold_at AS date,
  m.code AS marketplace_code,
  m.name AS marketplace_name,
  p.id AS product_id,
  p.sku AS product_sku,
  p.name AS product_name,
  ml.seller_article AS unmapped_article,
  s.quantity,
  s.unit_price,
  s.status,
  s.origin,
  COALESCE(SUM(fe.amount) FILTER (WHERE fe.entry_type IN ('revenue', 'refund')), 0) AS revenue,
  COALESCE(-SUM(fe.amount) FILTER (WHERE fe.entry_type IN ('cogs', 'cogs_reversal')), 0) AS cogs,
  COALESCE(-SUM(fe.amount) FILTER (WHERE fe.entry_type = 'expense'), 0) AS expenses,
  COALESCE(-SUM(fe.amount) FILTER (WHERE fe.entry_type = 'refund'), 0) AS refunds,
  COALESCE(SUM(fe.amount), 0) AS profit,
  CASE WHEN EXISTS (
    SELECT 1 FROM fifo_allocations fa
    WHERE fa.sale_id = s.id AND fa.is_estimated = 1 AND fa.quantity > 0
  ) THEN 1 ELSE 0 END AS has_shortage
FROM sales s
JOIN marketplace_accounts a ON a.id = s.account_id
JOIN marketplaces m ON m.id = a.marketplace_id
LEFT JOIN products p ON p.id = s.product_id
LEFT JOIN marketplace_listings ml ON ml.id = s.listing_id
LEFT JOIN financial_entries fe ON fe.sale_id = s.id
`

const asCode = (code: string): MarketplaceCode => {
  if (code !== 'ozon' && code !== 'wb') throw new Error(`Неизвестная площадка ${code}`)
  return code
}

const mapSale = (row: SaleRow): SaleItem => ({
  id: row.id,
  date: row.date,
  marketplace: { code: asCode(row.marketplace_code), name: row.marketplace_name },
  product:
    row.product_id === null || row.product_sku === null || row.product_name === null
      ? null
      : { id: row.product_id, sku: row.product_sku, name: row.product_name },
  unmappedArticle: row.product_id === null ? row.unmapped_article : null,
  quantity: row.quantity,
  unitPrice: row.unit_price,
  revenue: row.revenue,
  cogs: row.cogs,
  expenses: row.expenses,
  refunds: row.refunds,
  profit: row.profit,
  marginPct: calcMarginPct(row.profit, row.revenue),
  status: row.status,
  origin: row.origin,
  hasShortage: row.has_shortage === 1,
})

export const listSales = (
  app: AppDb,
  filter: { from: string; to: string; marketplace?: 'ozon' | 'wb'; productId?: number },
): SaleItem[] =>
  queryAll<SaleRow>(
    app,
    `${saleSelect}
WHERE s.sold_at >= :from AND s.sold_at <= :to
  AND (:marketplace IS NULL OR m.code = :marketplace)
  AND (:productId IS NULL OR s.product_id = :productId)
GROUP BY s.id
ORDER BY s.sold_at DESC, s.id DESC`,
    {
      from: filter.from,
      to: filter.to,
      marketplace: filter.marketplace ?? null,
      productId: filter.productId ?? null,
    },
  ).map(mapSale)

export const getSale = (app: AppDb, id: number): SaleDetails => {
  const row = queryOne<SaleRow>(app, `${saleSelect} WHERE s.id = :id GROUP BY s.id`, { id })
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Продажа не найдена')
  const sale = mapSale(row)
  const allocations = queryAll<{
    lot_id: number | null
    purchase_id: number | null
    received_at: string | null
    quantity: number
    unit_cost: number
    is_estimated: number
  }>(
    app,
    `SELECT fa.lot_id, pri.receipt_id AS purchase_id, l.received_at, fa.quantity, fa.unit_cost, fa.is_estimated
     FROM fifo_allocations fa
     LEFT JOIN inventory_lots l ON l.id = fa.lot_id
     LEFT JOIN purchase_receipt_items pri ON pri.id = l.purchase_item_id
     WHERE fa.sale_id = :id
     ORDER BY fa.id`,
    { id },
  )
  const expenseRows = queryAll<{ id: number; date: string; category_code: string; category_name: string; amount: number }>(
    app,
    `SELECT e.id, e.occurred_at AS date, e.category_code, c.name AS category_name, e.amount
     FROM expenses e JOIN expense_categories c ON c.code = e.category_code
     WHERE e.sale_id = :id AND e.status = 'active'
     ORDER BY e.occurred_at, e.id`,
    { id },
  )
  const returns = queryAll<{
    id: number
    date: string
    quantity: number
    refund_amount: number
    restock: number
    restored_cost: number
  }>(
    app,
    `SELECT r.id, r.returned_at AS date, r.quantity, r.refund_amount, r.restock,
            COALESCE(SUM(fe.amount), 0) AS restored_cost
     FROM sale_returns r
     LEFT JOIN fifo_allocations fa ON fa.return_id = r.id
     LEFT JOIN financial_entries fe ON fe.source_type = 'fifo_allocation' AND fe.source_id = fa.id
       AND fe.entry_type = 'cogs_reversal' AND fe.sale_id = r.sale_id
     WHERE r.sale_id = :id AND r.status = 'active'
     GROUP BY r.id
     ORDER BY r.returned_at, r.id`,
    { id },
  )
  return {
    sale,
    allocations: allocations.map((item) => ({
      lotId: item.lot_id,
      purchaseId: item.purchase_id,
      receivedAt: item.received_at,
      quantity: item.quantity,
      unitCost: item.unit_cost,
      total: item.quantity * item.unit_cost,
      isEstimated: item.is_estimated === 1,
    })),
    expenses: expenseRows.map((item) => ({
      id: item.id,
      date: item.date,
      categoryCode: item.category_code,
      categoryName: item.category_name,
      amount: item.amount,
    })),
    returns: returns.map((item) => ({
      id: item.id,
      date: item.date,
      quantity: item.quantity,
      refundAmount: item.refund_amount,
      restock: item.restock === 1,
      restoredCost: item.restored_cost,
    })),
    pnl: {
      revenue: sale.revenue,
      refunds: sale.refunds,
      cogs: sale.cogs,
      expenses: sale.expenses,
      profit: sale.profit,
      marginPct: sale.marginPct,
    },
  }
}

const findAccount = (tx: DbTx, marketplace: 'ozon' | 'wb') => {
  const account = tx
    .select({ id: marketplaceAccounts.id })
    .from(marketplaceAccounts)
    .innerJoin(marketplaces, eq(marketplaces.id, marketplaceAccounts.marketplaceId))
    .where(eq(marketplaces.code, marketplace))
    .get()
  if (!account) throw new AppError(404, 'NOT_FOUND', 'Площадка не найдена')
  return account
}

export const createSale = (app: AppDb, input: CreateSaleInput): { id: number } =>
  app.db.transaction((tx) => {
    const account = findAccount(tx, input.marketplace)
    const stamp = new Date().toISOString()
    const sale = tx
      .insert(sales)
      .values({
        accountId: account.id,
        productId: input.productId,
        externalId: `manual-${randomUUID()}`,
        soldAt: input.date,
        quantity: input.quantity,
        unitPrice: input.unitPrice,
        status: 'active',
        origin: 'manual',
        createdAt: stamp,
        updatedAt: stamp,
      })
      .returning()
      .get()
    if (!sale) throw new AppError(500, 'INTERNAL', 'Не удалось создать продажу')
    const expenseValues = (
      [
        ['commission', input.expenses?.commission],
        ['logistics', input.expenses?.logistics],
        ['advertising', input.expenses?.advertising],
      ] as const
    ).flatMap(([categoryCode, amount]) =>
      amount && amount > 0
        ? [
            {
              accountId: account.id,
              categoryCode,
              productId: input.productId,
              saleId: sale.id,
              occurredAt: input.date,
              amount,
              status: 'active' as const,
              origin: 'manual' as const,
              createdAt: stamp,
              updatedAt: stamp,
            },
          ]
        : [],
    )
    if (expenseValues.length > 0) tx.insert(expenses).values(expenseValues).run()
    recalculateProduct(tx, input.productId)
    return { id: sale.id }
  })

export const deleteSale = (app: AppDb, id: number): void => {
  app.db.transaction((tx) => {
    const sale = tx.select().from(sales).where(eq(sales.id, id)).get()
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Продажа не найдена')
    if (sale.origin === 'api') {
      throw new AppError(409, 'CONFLICT', 'Продажу из API площадки нельзя удалить: её состояние меняет только загрузка')
    }
    tx.delete(sales).where(eq(sales.id, id)).run()
    if (sale.productId !== null) recalculateProduct(tx, sale.productId)
  })
}

export const assignListingProduct = (tx: DbTx, listingId: number, productId: number): void => {
  const saleIds = tx
    .select({ id: sales.id })
    .from(sales)
    .where(eq(sales.listingId, listingId))
    .all()
    .map((row) => row.id)
  if (saleIds.length === 0) return
  tx.update(sales).set({ productId }).where(inArray(sales.id, saleIds)).run()
  tx.update(saleReturns).set({ productId }).where(inArray(saleReturns.saleId, saleIds)).run()
  tx.update(expenses).set({ productId }).where(inArray(expenses.saleId, saleIds)).run()
}

export const saleExists = (tx: DbTx, accountId: number, externalId: string) =>
  tx
    .select()
    .from(sales)
    .where(and(eq(sales.accountId, accountId), eq(sales.externalId, externalId)))
    .get()
