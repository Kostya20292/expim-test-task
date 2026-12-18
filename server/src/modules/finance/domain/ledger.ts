import type { FifoAllocation } from '../../inventory/domain/fifo'

export type LedgerSale = {
  id: number
  date: string
  revenue: number
  accountId: number
  marketplaceId: number
}

export type LedgerReturn = {
  id: number
  saleId: number
  date: string
  refundAmount: number
}

export type LedgerExpense = {
  id: number
  saleId: number | null
  date: string
  amount: number
  categoryCode: string
  accountId: number | null
  marketplaceId: number | null
}

export type LedgerAllocation = FifoAllocation & { id: number }

export type LedgerEntryDraft = {
  occurredAt: string
  entryType: 'revenue' | 'refund' | 'cogs' | 'cogs_reversal' | 'expense'
  categoryCode: string | null
  amount: number
  productId: number | null
  accountId: number | null
  marketplaceId: number | null
  saleId: number | null
  sourceType: 'sale' | 'return' | 'expense' | 'fifo_allocation'
  sourceId: number
}

export type LedgerInput = {
  productId: number
  sales: LedgerSale[]
  returns: LedgerReturn[]
  expenses: LedgerExpense[]
  allocations: LedgerAllocation[]
}

const expenseEntry = (expense: LedgerExpense, productId: number | null): LedgerEntryDraft => ({
  occurredAt: expense.date,
  entryType: 'expense',
  categoryCode: expense.categoryCode,
  amount: -expense.amount,
  productId,
  accountId: expense.accountId,
  marketplaceId: expense.marketplaceId,
  saleId: expense.saleId,
  sourceType: 'expense',
  sourceId: expense.id,
})

export const buildAccountExpenseEntries = (expenses: LedgerExpense[]): LedgerEntryDraft[] =>
  expenses.map((expense) => expenseEntry(expense, null))

export const buildLedgerEntries = (input: LedgerInput): LedgerEntryDraft[] => {
  const salesById = new Map(input.sales.map((sale) => [sale.id, sale]))
  const returnsById = new Map(input.returns.map((item) => [item.id, item]))
  const entries: LedgerEntryDraft[] = []

  for (const sale of input.sales) {
    entries.push({
      occurredAt: sale.date,
      entryType: 'revenue',
      categoryCode: null,
      amount: sale.revenue,
      productId: input.productId,
      accountId: sale.accountId,
      marketplaceId: sale.marketplaceId,
      saleId: sale.id,
      sourceType: 'sale',
      sourceId: sale.id,
    })
  }

  for (const item of input.returns) {
    const sale = salesById.get(item.saleId)
    entries.push({
      occurredAt: item.date,
      entryType: 'refund',
      categoryCode: null,
      amount: -item.refundAmount,
      productId: input.productId,
      accountId: sale?.accountId ?? null,
      marketplaceId: sale?.marketplaceId ?? null,
      saleId: item.saleId,
      sourceType: 'return',
      sourceId: item.id,
    })
  }

  for (const allocation of input.allocations) {
    const cost = Math.abs(allocation.quantity) * allocation.unitCost
    if (allocation.quantity > 0 && allocation.saleId !== null) {
      const sale = salesById.get(allocation.saleId)
      entries.push({
        occurredAt: allocation.date,
        entryType: 'cogs',
        categoryCode: null,
        amount: -cost,
        productId: input.productId,
        accountId: sale?.accountId ?? null,
        marketplaceId: sale?.marketplaceId ?? null,
        saleId: allocation.saleId,
        sourceType: 'fifo_allocation',
        sourceId: allocation.id,
      })
    }
    if (allocation.quantity < 0 && allocation.returnId !== null) {
      const item = returnsById.get(allocation.returnId)
      const sale = item ? salesById.get(item.saleId) : undefined
      entries.push({
        occurredAt: allocation.date,
        entryType: 'cogs_reversal',
        categoryCode: null,
        amount: cost,
        productId: input.productId,
        accountId: sale?.accountId ?? null,
        marketplaceId: sale?.marketplaceId ?? null,
        saleId: item?.saleId ?? null,
        sourceType: 'fifo_allocation',
        sourceId: allocation.id,
      })
    }
  }

  for (const expense of input.expenses) entries.push(expenseEntry(expense, input.productId))

  return entries
}
