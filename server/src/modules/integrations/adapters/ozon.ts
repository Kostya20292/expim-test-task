import { readFileSync } from 'node:fs'
import { rublesToKopecks } from '../money'
import type { MarketplaceAdapter, NormalizedExpense, RawRecord } from '../types'

type Accrual = {
  accrual_date?: string
  sku?: number
  quantity?: number
  seller_price?: { amount?: string }
  type_id?: number
  accrued?: { amount?: string }
}

const readFixture = (scenario: 'base' | 'retro'): RawRecord[] =>
  JSON.parse(readFileSync(new URL(`../fixtures/ozon/${scenario}.json`, import.meta.url), 'utf8')) as RawRecord[]

const expenseFrom = (externalId: string, accrual: Accrual): NormalizedExpense | null => {
  if (!accrual.type_id || accrual.type_id === 100 || !accrual.accrued?.amount || !accrual.accrual_date) return null
  const amount = Math.abs(rublesToKopecks(accrual.accrued.amount))
  if (amount === 0) return null
  return {
    externalId: `${externalId}:${accrual.type_id}`,
    externalType: String(accrual.type_id),
    amount,
    date: accrual.accrual_date,
  }
}

export const ozonAdapter: MarketplaceAdapter = {
  code: 'ozon',
  fetch: readFixture,
  normalize: (record) => {
    const accruals = record.payload.accruals
    if (!Array.isArray(accruals)) throw new Error(`Ozon ${record.externalId}: нет начислений`)
    const lines = accruals as Accrual[]
    const toExpenses = () =>
      lines.flatMap((line) => {
        const expense = expenseFrom(record.externalId, line)
        return expense ? [expense] : []
      })
    if (!record.payload.posting_number) {
      const expenses = toExpenses()
      const date = expenses[0]?.date
      if (!date) throw new Error(`Ozon ${record.externalId}: нет начислений кабинета`)
      return { kind: 'account_expenses', accountExpenses: { externalId: record.externalId, date, expenses } }
    }
    const saleLine = lines.find((line) => line.type_id === 100)
    if (!saleLine?.accrual_date || !saleLine.sku || !saleLine.quantity || !saleLine.seller_price?.amount) {
      throw new Error(`Ozon ${record.externalId}: нет строки продажи`)
    }
    return {
      kind: 'sale',
      sale: {
        externalId: record.externalId,
        listingExternalId: String(saleLine.sku),
        date: saleLine.accrual_date,
        quantity: saleLine.quantity,
        unitPrice: rublesToKopecks(saleLine.seller_price.amount),
        status: record.payload.status === 'cancelled' ? 'cancelled' : 'active',
        expenses: toExpenses(),
      },
    }
  },
}
