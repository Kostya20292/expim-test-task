import { readFileSync } from 'node:fs'
import {
  calcMarginPct,
  eachDate,
  formatDate,
  formatMoney,
  type BreakdownResponse,
  type DailyPoint,
  type DailyReport,
  type ExpensesReport,
  type MarketplaceCode,
  type Metric,
  type PnlResponse,
  type PnlRow,
  type ReportPeriod,
  type SummaryResponse,
} from '@expim/shared'
import type { AppDb } from '../../db/client'
import { getInventory } from '../inventory/service'
import { queryAll, queryOne } from '../../shared/sql'

const pnlSql = readFileSync(new URL('./sql/pnl.sql', import.meta.url), 'utf8')
const maxDenseChartDays = 366
const dayInMilliseconds = 86_400_000

type PnlSqlRow = {
  product_id: number | null
  product_name: string | null
  marketplace_code: string | null
  marketplace_name: string | null
  revenue: number
  cogs: number
  expenses: number
  profit: number
}

const asCode = (code: string): MarketplaceCode => {
  if (code !== 'ozon' && code !== 'wb') throw new Error(`Неизвестная площадка ${code}`)
  return code
}

const toPnlRow = (row: PnlSqlRow): PnlRow => ({
  productId: row.product_id,
  productName: row.product_name,
  marketplaceCode: row.marketplace_code === null ? null : asCode(row.marketplace_code),
  marketplaceName: row.marketplace_name,
  revenue: row.revenue,
  cogs: row.cogs,
  expenses: row.expenses,
  profit: row.profit,
  marginPct: calcMarginPct(row.profit, row.revenue),
})

const combine = (rows: PnlRow[], identity: Partial<PnlRow>): PnlRow => {
  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0)
  const cogs = rows.reduce((sum, row) => sum + row.cogs, 0)
  const expenses = rows.reduce((sum, row) => sum + row.expenses, 0)
  const profit = rows.reduce((sum, row) => sum + row.profit, 0)
  return {
    productId: identity.productId ?? null,
    productName: identity.productName ?? null,
    marketplaceCode: identity.marketplaceCode ?? null,
    marketplaceName: identity.marketplaceName ?? null,
    revenue,
    cogs,
    expenses,
    profit,
    marginPct: calcMarginPct(profit, revenue),
  }
}

const byKey = <K>(rows: PnlRow[], keyOf: (row: PnlRow) => K, identity: (row: PnlRow) => Partial<PnlRow>) => {
  const groups = new Map<K, PnlRow[]>()
  for (const row of rows) {
    const key = keyOf(row)
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.values()]
    .map((group) => combine(group, identity(group[0]!)))
    .sort((a, b) => b.profit - a.profit)
}

export const getPnl = (app: AppDb, from: string, to: string): PnlResponse => {
  const rows = queryAll<PnlSqlRow>(app, pnlSql, { from, to }).map(toPnlRow)
  return {
    rows,
    byProduct: byKey(rows, (row) => row.productId, (row) => ({
      productId: row.productId,
      productName: row.productName,
    })),
    byMarketplace: byKey(rows, (row) => row.marketplaceCode, (row) => ({
      marketplaceCode: row.marketplaceCode,
      marketplaceName: row.marketplaceName,
    })),
    total: combine(rows, {}),
  }
}

export const getReportPeriod = (app: AppDb): ReportPeriod | null => {
  const bounds = queryOne<{ first_date: string | null; last_date: string | null }>(
    app,
    `SELECT MIN(first_date) AS first_date, MAX(last_date) AS last_date
     FROM (
       SELECT MIN(received_at) AS first_date, MAX(received_at) AS last_date FROM purchase_receipts
       UNION ALL SELECT MIN(received_at), MAX(received_at) FROM inventory_lots
       UNION ALL SELECT MIN(sold_at), MAX(sold_at) FROM sales
       UNION ALL SELECT MIN(returned_at), MAX(returned_at) FROM sale_returns
       UNION ALL SELECT MIN(occurred_at), MAX(occurred_at) FROM expenses
       UNION ALL SELECT MIN(occurred_at), MAX(occurred_at) FROM financial_entries
     )`,
  )
  if (!bounds?.first_date || !bounds.last_date) return null
  return { from: bounds.first_date, to: bounds.last_date }
}

export const getSummary = (app: AppDb, from: string, to: string): SummaryResponse => {
  const totals = queryOne<{ revenue: number; cogs: number; expenses: number; profit: number; operation_count: number }>(
    app,
    `SELECT
       COALESCE(SUM(amount) FILTER (WHERE entry_type IN ('revenue', 'refund')), 0) AS revenue,
       COALESCE(-SUM(amount) FILTER (WHERE entry_type IN ('cogs', 'cogs_reversal')), 0) AS cogs,
       COALESCE(-SUM(amount) FILTER (WHERE entry_type = 'expense'), 0) AS expenses,
       COALESCE(SUM(amount), 0) AS profit,
       COUNT(*) AS operation_count
     FROM financial_entries
     WHERE occurred_at >= :from AND occurred_at <= :to`,
    { from, to },
  ) ?? { revenue: 0, cogs: 0, expenses: 0, profit: 0, operation_count: 0 }
  const sales = queryOne<{ units: number; sales_count: number }>(
    app,
    `SELECT COALESCE(SUM(quantity), 0) AS units, COUNT(*) AS sales_count
     FROM sales
     WHERE status = 'active' AND product_id IS NOT NULL AND sold_at >= :from AND sold_at <= :to`,
    { from, to },
  ) ?? { units: 0, sales_count: 0 }
  const returned = queryOne<{ units: number }>(
    app,
    `SELECT COALESCE(SUM(quantity), 0) AS units FROM sale_returns
     WHERE status = 'active' AND product_id IS NOT NULL AND returned_at >= :from AND returned_at <= :to`,
    { from, to },
  )
  const expensesByCategory = queryAll<{ code: string; name: string; amount: number }>(
    app,
    `SELECT c.code, c.name, COALESCE(-SUM(fe.amount), 0) AS amount
     FROM financial_entries fe
     JOIN expense_categories c ON c.code = fe.category_code
     WHERE fe.entry_type = 'expense' AND fe.occurred_at >= :from AND fe.occurred_at <= :to
     GROUP BY c.code, c.name
     ORDER BY amount DESC`,
    { from, to },
  )
  const shortage = queryOne<{ value: number }>(
    app,
    `SELECT COUNT(*) AS value FROM sales s
     WHERE s.status = 'active' AND s.sold_at >= :from AND s.sold_at <= :to
       AND EXISTS (
         SELECT 1 FROM fifo_allocations fa
         WHERE fa.sale_id = s.id AND fa.is_estimated = 1 AND fa.quantity > 0
       )`,
    { from, to },
  )
  const unmapped = queryOne<{ value: number }>(
    app,
    `SELECT COUNT(*) AS value FROM sales
     WHERE status = 'active' AND product_id IS NULL AND sold_at >= :from AND sold_at <= :to`,
    { from, to },
  )
  const inventory = getInventory(app, to)
  const purchases = queryOne<{ present: number }>(
    app,
    `SELECT EXISTS (SELECT 1 FROM purchase_receipts WHERE received_at BETWEEN :from AND :to) AS present`,
    { from, to },
  )
  return {
    hasOperations: totals.operation_count > 0 || sales.sales_count > 0 || (unmapped?.value ?? 0) > 0 || purchases?.present === 1,
    hasFinancialEntries: totals.operation_count > 0,
    revenue: totals.revenue,
    cogs: totals.cogs,
    expenses: totals.expenses,
    profit: totals.profit,
    marginPct: calcMarginPct(totals.profit, totals.revenue),
    unitsSold: sales.units - (returned?.units ?? 0),
    salesCount: sales.sales_count,
    expensesByCategory,
    inventory: { asOf: to, quantity: inventory.totalQuantity, value: inventory.totalValue },
    warnings: { shortageSales: shortage?.value ?? 0, unmappedOperations: unmapped?.value ?? 0 },
  }
}

export const getExpensesReport = (app: AppDb, from: string, to: string): ExpensesReport => {
  const rows = queryAll<{
    category_code: string
    category_name: string
    marketplace_code: string | null
    amount: number
  }>(
    app,
    `SELECT c.code AS category_code, c.name AS category_name, m.code AS marketplace_code,
            COALESCE(-SUM(fe.amount), 0) AS amount
     FROM financial_entries fe
     JOIN expense_categories c ON c.code = fe.category_code
     LEFT JOIN marketplaces m ON m.id = fe.marketplace_id
     WHERE fe.entry_type = 'expense' AND fe.occurred_at >= :from AND fe.occurred_at <= :to
     GROUP BY c.code, c.name, m.code
     ORDER BY amount DESC`,
    { from, to },
  ).map((row) => ({
    categoryCode: row.category_code,
    categoryName: row.category_name,
    marketplaceCode: row.marketplace_code === null ? null : asCode(row.marketplace_code),
    amount: row.amount,
  }))
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) }
}

export const getDaily = (app: AppDb, from: string, to: string): DailyReport => {
  const rows = queryAll<DailyPoint>(
    app,
    `SELECT occurred_at AS date,
            COALESCE(SUM(amount) FILTER (WHERE entry_type IN ('revenue', 'refund')), 0) AS revenue,
            COALESCE(SUM(amount), 0) AS profit
     FROM financial_entries
     WHERE occurred_at >= :from AND occurred_at <= :to
     GROUP BY occurred_at
     ORDER BY occurred_at`,
    { from, to },
  )
  const periodDays = (Date.parse(to) - Date.parse(from)) / dayInMilliseconds + 1
  if (periodDays > maxDenseChartDays) return { days: rows, hasGaps: true }

  const byDate = new Map(rows.map((row) => [row.date, row]))
  return {
    days: eachDate(from, to).map((date) => byDate.get(date) ?? { date, revenue: 0, profit: 0 }),
    hasGaps: false,
  }
}

type EntryRow = {
  id: number
  date: string
  entry_type: BreakdownResponse['groups'][number]['entries'][number]['entryType']
  category_code: string | null
  category_name: string | null
  amount: number
  product_id: number | null
  product_name: string | null
  marketplace_code: string | null
  marketplace_name: string | null
  source_type: string
  source_id: number
  sale_id: number | null
  sale_quantity: number | null
  sale_unit_price: number | null
  alloc_quantity: number | null
  alloc_unit_cost: number | null
  lot_id: number | null
  lot_received_at: string | null
  purchase_id: number | null
}

const entryLabel = (row: EntryRow): string => {
  if (row.entry_type === 'revenue' && row.sale_quantity !== null && row.sale_unit_price !== null) {
    return `Продажа · ${row.sale_quantity} × ${formatMoney(row.sale_unit_price)}`
  }
  if (row.entry_type === 'refund') return 'Возврат выручки'
  if ((row.entry_type === 'cogs' || row.entry_type === 'cogs_reversal') && row.alloc_quantity !== null && row.alloc_unit_cost !== null) {
    const action = row.entry_type === 'cogs' ? 'Списание' : 'Возврат в партию'
    const when = row.lot_received_at ? `партии от ${formatDate(row.lot_received_at)}` : 'оценочная себестоимость'
    return `${action} ${when} · ${Math.abs(row.alloc_quantity)} × ${formatMoney(row.alloc_unit_cost)}`
  }
  return row.category_name ?? 'Операция'
}

const matchesMetric = (row: EntryRow, metric: Metric, category?: string): boolean => {
  if (metric === 'profit') return true
  if (metric === 'revenue') return row.entry_type === 'revenue' || row.entry_type === 'refund'
  if (metric === 'cogs') return row.entry_type === 'cogs' || row.entry_type === 'cogs_reversal'
  if (row.entry_type !== 'expense') return false
  return !category || row.category_code === category
}

const groupOf = (row: EntryRow): { key: string; label: string } => {
  if (row.entry_type === 'revenue' || row.entry_type === 'refund') return { key: 'revenue', label: 'Выручка' }
  if (row.entry_type === 'cogs' || row.entry_type === 'cogs_reversal') return { key: 'cogs', label: 'Себестоимость' }
  return { key: row.category_code ?? 'expense', label: row.category_name ?? 'Расходы' }
}

export const getBreakdown = (
  app: AppDb,
  filter: { from: string; to: string; metric: Metric; productId?: number | null; marketplace?: MarketplaceCode | null; category?: string },
): BreakdownResponse => {
  const rows = queryAll<EntryRow>(
    app,
    `SELECT
       fe.id, fe.occurred_at AS date, fe.entry_type, fe.category_code, c.name AS category_name, fe.amount,
       fe.product_id, p.name AS product_name, m.code AS marketplace_code, m.name AS marketplace_name,
       fe.source_type, fe.source_id, fe.sale_id, s.quantity AS sale_quantity, s.unit_price AS sale_unit_price,
       fa.quantity AS alloc_quantity, fa.unit_cost AS alloc_unit_cost, fa.lot_id, l.received_at AS lot_received_at,
       pri.receipt_id AS purchase_id
     FROM financial_entries fe
     LEFT JOIN products p ON p.id = fe.product_id
     LEFT JOIN marketplaces m ON m.id = fe.marketplace_id
     LEFT JOIN expense_categories c ON c.code = fe.category_code
     LEFT JOIN sales s ON s.id = fe.sale_id
     LEFT JOIN fifo_allocations fa ON fe.source_type = 'fifo_allocation' AND fa.id = fe.source_id
     LEFT JOIN inventory_lots l ON l.id = fa.lot_id
     LEFT JOIN purchase_receipt_items pri ON pri.id = l.purchase_item_id
     WHERE fe.occurred_at >= :from AND fe.occurred_at <= :to
       AND (:filterByProduct = 0 OR fe.product_id IS :productId)
       AND (:filterByMarketplace = 0 OR m.code IS :marketplace)
     ORDER BY fe.occurred_at, fe.id`,
    {
      from: filter.from,
      to: filter.to,
      filterByProduct: filter.productId === undefined ? 0 : 1,
      productId: filter.productId ?? null,
      filterByMarketplace: filter.marketplace === undefined ? 0 : 1,
      marketplace: filter.marketplace ?? null,
    },
  ).filter((row) => matchesMetric(row, filter.metric, filter.category))

  const groups = new Map<string, BreakdownResponse['groups'][number]>()
  const sign = filter.metric === 'expenses' || filter.metric === 'cogs' ? -1 : 1
  for (const row of rows) {
    const group = groupOf(row)
    const current = groups.get(group.key) ?? { key: group.key, label: group.label, total: 0, entries: [] }
    const amount = sign * row.amount
    current.total += amount
    current.entries.push({
      id: row.id,
      date: row.date,
      entryType: row.entry_type,
      categoryCode: row.category_code,
      amount,
      product: row.product_id === null || row.product_name === null ? null : { id: row.product_id, name: row.product_name },
      marketplace:
        row.marketplace_code === null || row.marketplace_name === null
          ? null
          : { code: asCode(row.marketplace_code), name: row.marketplace_name },
      source: {
        type: row.source_type,
        id: row.source_id,
        label: entryLabel(row),
        saleId: row.sale_id,
        lot:
          row.lot_id === null || row.lot_received_at === null || row.alloc_unit_cost === null
            ? null
            : {
                id: row.lot_id,
                receivedAt: row.lot_received_at,
                unitCost: row.alloc_unit_cost,
                purchaseId: row.purchase_id,
              },
      },
    })
    groups.set(group.key, current)
  }
  const items = [...groups.values()]
  return { metric: filter.metric, total: items.reduce((sum, group) => sum + group.total, 0), groups: items }
}
