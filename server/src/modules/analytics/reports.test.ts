import { describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { repairProjections } from '../../db/repair-projections'
import { expenses, saleReturns } from '../../db/schema'
import { resetToBaseline, seedIfEmpty } from '../../db/seed'
import { getCatalog } from '../catalog/service'
import { recalculateAccountExpenses, recalculateProduct } from '../finance/recalc.service'
import { getInventory } from '../inventory/service'
import { createPurchase, deletePurchase } from '../purchasing/service'
import { createSale, deleteSale, getSale, listSales } from '../sales/service'
import {
  getBreakdown,
  getDaily,
  getExpensesReport,
  getPnl,
  getReportPeriod,
  getSummary,
} from './service'

const period = { from: '2026-12-01', to: '2026-12-31' }

const freshDb = () => {
  const app = createDb(':memory:')
  seedIfEmpty(app)
  return app
}

describe('отчёты на эталонных данных', () => {
  it('считает P&L, маржу и остатки', () => {
    const app = freshDb()
    const summary = getSummary(app, period.from, period.to)
    expect(summary).toMatchObject({
      revenue: 690000,
      cogs: 400000,
      expenses: 129000,
      profit: 161000,
      marginPct: 23.33,
      unitsSold: 5,
      salesCount: 3,
      inventory: { quantity: 4, value: 280000 },
    })

    const pnl = getPnl(app, period.from, period.to)
    expect(pnl.rows).toEqual([
      expect.objectContaining({
        productName: 'Товар Б',
        marketplaceCode: 'ozon',
        profit: 76000,
        marginPct: 31.67,
      }),
      expect.objectContaining({
        productName: 'Товар А',
        marketplaceCode: 'ozon',
        profit: 65000,
        marginPct: 21.67,
      }),
      expect.objectContaining({
        productName: 'Товар А',
        marketplaceCode: 'wb',
        profit: 20000,
        marginPct: 13.33,
      }),
    ])
    expect(pnl.total.profit).toBe(161000)
    expect(getInventory(app, '2026-12-31').products).toEqual([
      expect.objectContaining({ name: 'Товар А', quantity: 1, value: 100000 }),
      expect.objectContaining({ name: 'Товар Б', quantity: 3, value: 180000 }),
    ])
  })

  it('детализация прибыли сходится с показателем и показывает партии', () => {
    const app = freshDb()
    const breakdown = getBreakdown(app, { ...period, metric: 'profit' })
    expect(breakdown.total).toBe(161000)
    const cogs = breakdown.groups.find((group) => group.key === 'cogs')
    expect(cogs?.entries.some((entry) => entry.source.lot?.receivedAt === '2026-12-01')).toBe(true)
    expect(cogs?.total).toBe(-400000)
  })

  it('учитывает расходы кабинета без товара и расходы без площадки во всех итогах', () => {
    const app = freshDb()
    const accountExpense = { occurredAt: '2026-12-10', status: 'active', origin: 'manual', createdAt: '2026-12-10', updatedAt: '2026-12-10' } as const
    app.db.transaction((tx) => {
      tx.insert(expenses)
        .values([
          { ...accountExpense, accountId: 1, categoryCode: 'commission', amount: 25000 },
          { ...accountExpense, accountId: null, categoryCode: 'other', amount: 10000 },
        ])
        .run()
      recalculateAccountExpenses(tx)
      recalculateAccountExpenses(tx)
    })

    const pnl = getPnl(app, period.from, period.to)
    expect(pnl.total).toMatchObject({ expenses: 164000, profit: 126000 })
    expect(pnl.total.profit).toBe(getSummary(app, period.from, period.to).profit)
    expect(pnl.byProduct.find((row) => row.productId === null)?.profit).toBe(-35000)
    expect(pnl.byMarketplace.find((row) => row.marketplaceCode === 'ozon')?.profit).toBe(116000)
    expect(pnl.byMarketplace.find((row) => row.marketplaceCode === null)?.profit).toBe(-10000)
    expect(getBreakdown(app, { ...period, metric: 'profit', productId: null }).total).toBe(-35000)
    const unassigned = getBreakdown(app, { ...period, metric: 'expenses', marketplace: null })
    expect(unassigned.total).toBe(10000)
    expect(unassigned.groups).toMatchObject([{ total: 10000, entries: [{ amount: 10000 }] }])
    expect(getExpensesReport(app, period.from, period.to).total).toBe(164000)
  })

  it('отличает период только с поступлениями от пустого и сохраняет исторические остатки', () => {
    const app = freshDb()
    expect(getSummary(app, '2026-12-01', '2026-12-04')).toMatchObject({
      hasOperations: true,
      salesCount: 0,
      inventory: { quantity: 9, value: 680000 },
    })
    expect(getSummary(app, '2027-01-01', '2027-01-31')).toMatchObject({
      hasOperations: false,
      inventory: { quantity: 4, value: 280000 },
    })
  })

  it('определяет полный период по фактическим операциям, включая исправления и возвраты', () => {
    const app = createDb(':memory:')
    expect(getReportPeriod(app)).toBeNull()

    seedIfEmpty(app)
    const product = listSales(app, period).find((item) => item.date === '2026-12-05')?.product
    if (!product) throw new Error('Нет эталонного товара')
    const receipt = createPurchase(app, {
      date: '2019-12-31',
      productId: product.id,
      quantity: 1,
      unitCost: 50000,
    })
    const sale = createSale(app, {
      date: '2031-01-01',
      marketplace: 'ozon',
      productId: product.id,
      quantity: 1,
      unitPrice: 150000,
    })
    expect(getReportPeriod(app)).toEqual({ from: '2019-12-31', to: '2031-01-01' })

    app.db.transaction((tx) => {
      tx.insert(saleReturns)
        .values({
          accountId: 1,
          saleId: sale.id,
          productId: product.id,
          externalId: 'late-return',
          returnedAt: '2031-01-03',
          quantity: 1,
          refundAmount: 150000,
          restock: true,
          status: 'active',
          origin: 'api',
          createdAt: '2031-01-03',
          updatedAt: '2031-01-03',
        })
        .run()
      recalculateProduct(tx, product.id)
    })
    expect(getReportPeriod(app)).toEqual({ from: '2019-12-31', to: '2031-01-03' })
    expect(getDaily(app, '2019-12-31', '2031-01-03')).toMatchObject({
      hasGaps: true,
      days: [
        { date: '2026-12-05' },
        { date: '2026-12-06' },
        { date: '2026-12-07' },
        { date: '2031-01-01', revenue: 150000 },
        { date: '2031-01-03', revenue: -150000 },
      ],
    })
    deletePurchase(app, receipt.id)
    expect(getReportPeriod(app)).toEqual({ from: '2026-12-01', to: '2031-01-03' })
    expect(getDaily(app, '2026-12-04', '2026-12-06')).toMatchObject({
      hasGaps: false,
      days: [{ date: '2026-12-04', revenue: 0 }, { date: '2026-12-05' }, { date: '2026-12-06' }],
    })
  })

  it('при обновлении исправляет сохранённые проекции без удаления операций', () => {
    const app = freshDb()
    const sale = listSales(app, period).find((item) => item.date === '2026-12-05')
    if (!sale?.product) throw new Error('Нет эталонной продажи')

    app.db
      .insert(saleReturns)
      .values({
        accountId: 1,
        saleId: sale.id,
        productId: sale.product.id,
        externalId: 'old-return',
        returnedAt: sale.date,
        quantity: 1,
        refundAmount: 150000,
        restock: true,
        status: 'active',
        origin: 'api',
        createdAt: sale.date,
        updatedAt: sale.date,
      })
      .run()
    expect(getSale(app, sale.id).sale.cogs).toBe(180000)

    repairProjections(app)
    expect(getSale(app, sale.id).sale.cogs).toBe(80000)
    expect(getSale(app, sale.id).returns).toHaveLength(1)
    expect(app.sqlite.pragma('user_version', { simple: true })).toBe(1)

    const breakdown = getBreakdown(app, { ...period, metric: 'profit' })
    repairProjections(app)
    expect(getBreakdown(app, { ...period, metric: 'profit' })).toEqual(breakdown)
  })

  it('поступление задним числом меняет себестоимость уже существующей продажи', () => {
    const app = freshDb()
    const productA = listSales(app, period).find((sale) => sale.date === '2026-12-05')
    if (!productA?.product) throw new Error('нет эталонной продажи')
    createPurchase(app, {
      date: '2026-12-02',
      productId: productA.product.id,
      quantity: 2,
      unitCost: 50000,
    })
    expect(getSale(app, productA.id).sale.cogs).toBe(130000)
    expect(getSummary(app, period.from, period.to).profit).toBe(261000)
  })

  it('создаёт новый товар вместе с поступлением и откатывает оба при ошибке', () => {
    const app = freshDb()
    createPurchase(app, {
      date: '2026-12-08',
      newProduct: { sku: 'C-002', name: 'Товар Г' },
      quantity: 2,
      unitCost: 30000,
    })
    expect(getInventory(app, '2026-12-31').products).toEqual(
      expect.arrayContaining([expect.objectContaining({ sku: 'C-002', quantity: 2, value: 60000 })]),
    )

    const failed = () =>
      createPurchase(app, {
        date: '2026-12-08',
        newProduct: { sku: 'C-003', name: 'Товар Д' },
        quantity: 0,
        unitCost: 30000,
      })
    expect(failed).toThrow()
    expect(getCatalog(app).products.some((product) => product.sku === 'C-003')).toBe(false)
  })

  it('добавление и удаление продажи возвращает показатели к эталону', () => {
    const app = freshDb()
    const productB = getPnl(app, period.from, period.to).byProduct.find(
      (row) => row.productName === 'Товар Б',
    )
    if (!productB?.productId) throw new Error('нет товара Б')
    const created = createSale(app, {
      date: '2026-12-15',
      marketplace: 'ozon',
      productId: productB.productId,
      quantity: 5,
      unitPrice: 120000,
    })
    expect(getSale(app, created.id).sale.hasShortage).toBe(true)
    expect(getSummary(app, period.from, period.to).warnings.shortageSales).toBe(1)
    deleteSale(app, created.id)
    expect(getSummary(app, period.from, period.to).profit).toBe(161000)
  })

  it('сброс возвращает эталон после изменений', () => {
    const app = freshDb()
    const product = listSales(app, period)[0]?.product
    if (!product) throw new Error('нет товара')
    createPurchase(app, { date: '2026-12-02', productId: product.id, quantity: 1, unitCost: 100 })
    resetToBaseline(app)
    expect(getSummary(app, period.from, period.to).profit).toBe(161000)
  })
})
