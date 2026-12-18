import { describe, expect, it } from 'vitest'
import { buildLedgerEntries } from './ledger'

describe('buildLedgerEntries', () => {
  it('ставит доходы в плюс, расходы и себестоимость в минус', () => {
    const entries = buildLedgerEntries({
      productId: 1,
      sales: [{ id: 1, date: '2026-12-05', revenue: 300000, accountId: 1, marketplaceId: 1 }],
      returns: [{ id: 7, saleId: 1, date: '2026-12-08', refundAmount: 150000 }],
      expenses: [
        {
          id: 3,
          saleId: 1,
          date: '2026-12-05',
          amount: 30000,
          categoryCode: 'commission',
          accountId: 1,
          marketplaceId: 1,
        },
      ],
      allocations: [
        {
          id: 11,
          lotId: 1,
          saleId: 1,
          returnId: null,
          quantity: 1,
          unitCost: 80000,
          date: '2026-12-05',
          isEstimated: false,
        },
        {
          id: 12,
          lotId: 1,
          saleId: null,
          returnId: 7,
          quantity: -1,
          unitCost: 80000,
          date: '2026-12-08',
          isEstimated: false,
        },
      ],
    })

    expect(entries.find((entry) => entry.entryType === 'revenue')?.amount).toBe(300000)
    expect(entries.find((entry) => entry.entryType === 'refund')?.amount).toBe(-150000)
    expect(entries.find((entry) => entry.entryType === 'cogs')?.amount).toBe(-80000)
    expect(entries.find((entry) => entry.entryType === 'cogs_reversal')?.amount).toBe(80000)
    expect(entries.find((entry) => entry.entryType === 'expense')).toMatchObject({
      amount: -30000,
      categoryCode: 'commission',
    })
    expect(entries.reduce((sum, entry) => sum + entry.amount, 0)).toBe(120000)
  })

  it('на эталоне задания сумма проводок равна прибыли 1 610 ₽', () => {
    const entries = buildLedgerEntries({
      productId: 1,
      sales: [
        { id: 1, date: '2026-12-05', revenue: 300000, accountId: 1, marketplaceId: 1 },
        { id: 2, date: '2026-12-06', revenue: 150000, accountId: 2, marketplaceId: 2 },
      ],
      returns: [],
      expenses: [
        { id: 1, saleId: 1, date: '2026-12-05', amount: 30000, categoryCode: 'commission', accountId: 1, marketplaceId: 1 },
        { id: 2, saleId: 1, date: '2026-12-05', amount: 10000, categoryCode: 'logistics', accountId: 1, marketplaceId: 1 },
        { id: 3, saleId: 1, date: '2026-12-05', amount: 15000, categoryCode: 'advertising', accountId: 1, marketplaceId: 1 },
        { id: 4, saleId: 2, date: '2026-12-06', amount: 15000, categoryCode: 'commission', accountId: 2, marketplaceId: 2 },
        { id: 5, saleId: 2, date: '2026-12-06', amount: 5000, categoryCode: 'logistics', accountId: 2, marketplaceId: 2 },
        { id: 6, saleId: 2, date: '2026-12-06', amount: 10000, categoryCode: 'advertising', accountId: 2, marketplaceId: 2 },
      ],
      allocations: [
        { id: 1, lotId: 1, saleId: 1, returnId: null, quantity: 1, unitCost: 80000, date: '2026-12-05', isEstimated: false },
        { id: 2, lotId: 2, saleId: 1, returnId: null, quantity: 1, unitCost: 100000, date: '2026-12-05', isEstimated: false },
        { id: 3, lotId: 2, saleId: 2, returnId: null, quantity: 1, unitCost: 100000, date: '2026-12-06', isEstimated: false },
      ],
    })
    const productB = buildLedgerEntries({
      productId: 2,
      sales: [{ id: 3, date: '2026-12-07', revenue: 240000, accountId: 1, marketplaceId: 1 }],
      returns: [],
      expenses: [
        { id: 7, saleId: 3, date: '2026-12-07', amount: 24000, categoryCode: 'commission', accountId: 1, marketplaceId: 1 },
        { id: 8, saleId: 3, date: '2026-12-07', amount: 12000, categoryCode: 'logistics', accountId: 1, marketplaceId: 1 },
        { id: 9, saleId: 3, date: '2026-12-07', amount: 8000, categoryCode: 'advertising', accountId: 1, marketplaceId: 1 },
      ],
      allocations: [
        { id: 4, lotId: 3, saleId: 3, returnId: null, quantity: 2, unitCost: 60000, date: '2026-12-07', isEstimated: false },
      ],
    })

    expect([...entries, ...productB].reduce((sum, entry) => sum + entry.amount, 0)).toBe(161000)
  })
})
