import { describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { seedIfEmpty } from '../../db/seed'
import { getInventory } from '../inventory/service'
import { deleteSale, getSale, listSales } from '../sales/service'
import { getBreakdown, getPnl, getSummary } from '../analytics/service'
import { createProduct, listUnmappedListings, mapListing } from '../catalog/service'
import { syncMarketplace } from './sync.service'

const period = { from: '2026-12-01', to: '2026-12-31' }

const freshDb = () => {
  const app = createDb(':memory:')
  seedIfEmpty(app)
  return app
}

describe('синхронизация с площадками', () => {
  it('повторная загрузка не создаёт дублей', () => {
    const app = freshDb()
    syncMarketplace(app, 'ozon', 'base')
    const second = syncMarketplace(app, 'ozon', 'base')
    expect(second.rowsNew).toBe(0)
    expect(second.rowsChanged).toBe(0)
    expect(second.rowsUnchanged).toBe(second.rowsFetched)
    const sales = listSales(app, period).filter((sale) => sale.origin === 'api')
    expect(sales).toHaveLength(3)
  })

  it('применяет ранее полученную версию, если текущее состояние отличается', () => {
    const app = freshDb()
    const currentSale = () => listSales(app, period).find((sale) => sale.date === '2026-12-10')

    syncMarketplace(app, 'ozon', 'retro')
    expect(currentSale()?.status).toBe('cancelled')
    syncMarketplace(app, 'ozon', 'base')
    expect(currentSale()?.status).toBe('active')
    expect(syncMarketplace(app, 'ozon', 'retro').rowsChanged).toBe(2)
    expect(currentSale()?.status).toBe('cancelled')
    expect(syncMarketplace(app, 'ozon', 'retro').rowsChanged).toBe(0)
  })

  it('не даёт удалить продажу, загруженную из API', () => {
    const app = freshDb()
    syncMarketplace(app, 'wb', 'retro')
    const importedSale = listSales(app, period).find((sale) => sale.date === '2026-12-11')
    if (!importedSale) throw new Error('Нет загруженной продажи')
    const initialProfit = getSummary(app, period.from, period.to).profit

    expect(() => deleteSale(app, importedSale.id)).toThrow(/нельзя удалить/)
    expect(getSale(app, importedSale.id).returns).toHaveLength(1)
    expect(getSummary(app, period.from, period.to).profit).toBe(initialProfit)
  })

  it('проводит расходы кабинета без товара в итоги и не дублирует их', () => {
    const app = freshDb()
    syncMarketplace(app, 'ozon', 'base')
    expect(syncMarketplace(app, 'ozon', 'retro').rowsNew).toBe(2)

    const storage = getPnl(app, period.from, period.to).rows.find((row) => row.productId === null)
    expect(storage).toMatchObject({ marketplaceCode: 'ozon', expenses: 35000, profit: -35000 })
    expect(getSummary(app, period.from, period.to).expensesByCategory).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'storage', amount: 35000 })]),
    )

    syncMarketplace(app, 'ozon', 'retro')
    expect(getPnl(app, period.from, period.to).rows.filter((row) => row.productId === null)).toHaveLength(1)
    expect(getBreakdown(app, { ...period, metric: 'expenses', productId: null }).total).toBe(35000)
  })

  it('изменения задним числом пересчитывают FIFO и учитывают отмену и возврат', () => {
    const app = freshDb()
    syncMarketplace(app, 'ozon', 'retro')
    const decemberSale = listSales(app, period).find((sale) => sale.date === '2026-12-05' && sale.origin === 'import')
    if (!decemberSale) throw new Error('нет продажи 05.12')
    expect(getSale(app, decemberSale.id).sale.cogs).toBe(200000)

    const cancelled = listSales(app, period).find((sale) => sale.date === '2026-12-10')
    expect(cancelled?.status).toBe('cancelled')
    expect(getSummary(app, period.from, period.to).revenue).toBeGreaterThan(690000)

    syncMarketplace(app, 'wb', 'base')
    const afterSale = getInventory(app, '2026-12-31').products.find((product) => product.name === 'Товар Б')
    syncMarketplace(app, 'wb', 'retro')
    const afterReturn = getInventory(app, '2026-12-31').products.find((product) => product.name === 'Товар Б')
    expect(afterReturn?.quantity).toBe((afterSale?.quantity ?? 0) + 1)
  })

  it('сохраняет операцию без сопоставленного товара и предупреждает о ней', () => {
    const app = freshDb()
    syncMarketplace(app, 'ozon', 'base')
    const summary = getSummary(app, period.from, period.to)
    expect(summary.warnings.unmappedOperations).toBe(1)
    expect(listSales(app, period).some((sale) => sale.product === null && sale.unmappedArticle === 'C-001')).toBe(true)
  })

  it('после сопоставления карточки включает её продажи и расходы в прибыль', () => {
    const app = freshDb()
    syncMarketplace(app, 'ozon', 'base')
    const before = getSummary(app, period.from, period.to)
    const listing = listUnmappedListings(app).find((item) => item.sellerArticle === 'C-001')
    if (!listing) throw new Error('Нет несопоставленной карточки')
    expect(listing.salesCount).toBe(1)

    const product = createProduct(app, { sku: 'C-001', name: 'Товар В' })
    mapListing(app, listing.id, product.id)

    const after = getSummary(app, period.from, period.to)
    expect(after.warnings.unmappedOperations).toBe(0)
    expect(after.revenue - before.revenue).toBe(90000)
    expect(after.expenses - before.expenses).toBe(15000)
    expect(listUnmappedListings(app)).toHaveLength(0)
    expect(() => mapListing(app, listing.id, product.id)).toThrow(/уже сопоставлена/)

    syncMarketplace(app, 'ozon', 'retro')
    expect(listSales(app, period).find((sale) => sale.unmappedArticle === 'C-001')).toBeUndefined()
  })

  it('объясняет выручку и себестоимость сделки после возврата в другой день', () => {
    const app = freshDb()
    syncMarketplace(app, 'wb', 'retro')
    const saleDate = '2026-12-11'
    const sale = listSales(app, { from: saleDate, to: saleDate })[0]!
    const details = getSale(app, sale.id)

    expect(getSummary(app, saleDate, saleDate)).toMatchObject({ revenue: 125000, profit: 42000 })
    expect(details.pnl).toMatchObject({ revenue: 0, refunds: 125000, cogs: 0, profit: -28000 })
    expect(details.allocations).toMatchObject([{ total: 60000 }])
    expect(details.returns).toMatchObject([
      { date: '2026-12-14', refundAmount: 125000, restock: true, restoredCost: 60000 },
    ])
    expect(details.expenses).toEqual(expect.arrayContaining([
      expect.objectContaining({ date: '2026-12-14', amount: 5000 }),
    ]))
  })
})
