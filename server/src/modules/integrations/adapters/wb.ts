import { readFileSync } from 'node:fs'
import { rublesToKopecks } from '../money'
import type { MarketplaceAdapter, RawRecord } from '../types'

const readFixture = (scenario: 'base' | 'retro'): RawRecord[] =>
  JSON.parse(readFileSync(new URL(`../fixtures/wb/${scenario}.json`, import.meta.url), 'utf8')) as RawRecord[]

const numberField = (payload: Record<string, unknown>, key: string): number => {
  const value = payload[key]
  if (typeof value !== 'number') throw new Error(`WB: нет поля ${key}`)
  return value
}

export const wbAdapter: MarketplaceAdapter = {
  code: 'wb',
  fetch: readFixture,
  normalize: (record) => {
    const payload = record.payload
    const nmId = numberField(payload, 'nmId')
    const quantity = numberField(payload, 'quantity')
    const price = rublesToKopecks(numberField(payload, 'retailPrice'))
    const srid = payload.srid
    if (typeof srid !== 'string') throw new Error(`WB ${record.externalId}: нет srid`)
    const delivery = typeof payload.deliveryRub === 'number' ? rublesToKopecks(payload.deliveryRub) : 0
    const commission = typeof payload.ppvzSalesCommission === 'number' ? rublesToKopecks(payload.ppvzSalesCommission) : 0

    if (payload.docTypeName === 'Возврат') {
      const date = payload.returnDt
      if (typeof date !== 'string') throw new Error(`WB ${record.externalId}: нет даты возврата`)
      return {
        kind: 'return',
        saleReturn: {
          externalId: record.externalId,
          saleExternalId: srid,
          listingExternalId: String(nmId),
          date,
          quantity,
          refundAmount: price * quantity,
          restock: true,
          expenses:
            delivery > 0
              ? [{ externalId: `${record.externalId}:delivery`, externalType: 'delivery', amount: delivery, date }]
              : [],
        },
      }
    }

    const date = payload.saleDt
    if (typeof date !== 'string') throw new Error(`WB ${record.externalId}: нет даты продажи`)
    return {
      kind: 'sale',
      sale: {
        externalId: srid,
        listingExternalId: String(nmId),
        date,
        quantity,
        unitPrice: price,
        status: 'active',
        expenses: [
          commission > 0
            ? { externalId: `${srid}:commission`, externalType: 'sale_commission', amount: commission, date }
            : null,
          delivery > 0 ? { externalId: `${srid}:delivery`, externalType: 'delivery', amount: delivery, date } : null,
        ].flatMap((item) => (item ? [item] : [])),
      },
    }
  },
}
