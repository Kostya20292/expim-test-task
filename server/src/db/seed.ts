import { count } from 'drizzle-orm'
import type { AppDb, DbTx } from './client'
import {
  expenseCategories,
  expenses,
  inventoryLots,
  marketplaceAccounts,
  marketplaceFeeMappings,
  marketplaceListings,
  marketplaces,
  products,
  purchaseReceiptItems,
  purchaseReceipts,
  sales,
} from './schema'
import { recalculateProduct } from '../modules/finance/recalc.service'

const now = '2026-12-01T00:00:00.000Z'

const requireRow = <T>(row: T | undefined, message: string): T => {
  if (!row) throw new Error(message)
  return row
}

const insertReference = (tx: DbTx) => {
  const ozon = requireRow(
    tx.insert(marketplaces).values({ code: 'ozon', name: 'Ozon' }).returning().get(),
    'Ozon',
  )
  const wb = requireRow(
    tx.insert(marketplaces).values({ code: 'wb', name: 'Wildberries' }).returning().get(),
    'WB',
  )
  const ozonAccount = requireRow(
    tx.insert(marketplaceAccounts).values({ marketplaceId: ozon.id, name: 'Ozon' }).returning().get(),
    'кабинет Ozon',
  )
  const wbAccount = requireRow(
    tx.insert(marketplaceAccounts).values({ marketplaceId: wb.id, name: 'Wildberries' }).returning().get(),
    'кабинет WB',
  )

  tx.insert(expenseCategories)
    .values([
      { code: 'commission', name: 'Комиссия маркетплейса' },
      { code: 'logistics', name: 'Логистика' },
      { code: 'advertising', name: 'Реклама' },
      { code: 'storage', name: 'Хранение' },
      { code: 'penalty', name: 'Штрафы' },
      { code: 'other', name: 'Прочие расходы' },
    ])
    .run()

  for (const marketplaceId of [ozon.id, wb.id]) {
    tx.insert(marketplaceFeeMappings)
      .values([
        { marketplaceId, externalType: '101', categoryCode: 'commission' },
        { marketplaceId, externalType: '102', categoryCode: 'logistics' },
        { marketplaceId, externalType: '103', categoryCode: 'advertising' },
        { marketplaceId, externalType: '104', categoryCode: 'storage' },
        { marketplaceId, externalType: 'sale_commission', categoryCode: 'commission' },
        { marketplaceId, externalType: 'delivery', categoryCode: 'logistics' },
      ])
      .run()
  }

  const productA = requireRow(
    tx.insert(products).values({ sku: 'A-001', name: 'Товар А', createdAt: now }).returning().get(),
    'Товар А',
  )
  const productB = requireRow(
    tx.insert(products).values({ sku: 'B-001', name: 'Товар Б', createdAt: now }).returning().get(),
    'Товар Б',
  )

  tx.insert(marketplaceListings)
    .values([
      { accountId: ozonAccount.id, productId: productA.id, externalProductId: '1001', sellerArticle: 'A-001' },
      { accountId: ozonAccount.id, productId: productB.id, externalProductId: '1002', sellerArticle: 'B-001' },
      { accountId: ozonAccount.id, productId: null, externalProductId: '1999', sellerArticle: 'C-001' },
      { accountId: wbAccount.id, productId: productA.id, externalProductId: '2001', sellerArticle: 'A-001' },
      { accountId: wbAccount.id, productId: productB.id, externalProductId: '2002', sellerArticle: 'B-001' },
    ])
    .run()

  return { ozonAccount, wbAccount, productA, productB }
}

const insertBaseline = (
  tx: DbTx,
  refs: ReturnType<typeof insertReference>,
) => {
  const receipts = [
    { date: '2026-12-01', productId: refs.productA.id, quantity: 1, unitCost: 80000 },
    { date: '2026-12-03', productId: refs.productA.id, quantity: 3, unitCost: 100000 },
    { date: '2026-12-04', productId: refs.productB.id, quantity: 5, unitCost: 60000 },
  ]

  for (const receipt of receipts) {
    const header = requireRow(
      tx
        .insert(purchaseReceipts)
        .values({ receivedAt: receipt.date, origin: 'import', createdAt: now })
        .returning()
        .get(),
      'поступление',
    )
    const item = requireRow(
      tx
        .insert(purchaseReceiptItems)
        .values({
          receiptId: header.id,
          productId: receipt.productId,
          quantity: receipt.quantity,
          unitCost: receipt.unitCost,
        })
        .returning()
        .get(),
      'строка поступления',
    )
    tx.insert(inventoryLots)
      .values({
        productId: receipt.productId,
        sourceType: 'purchase',
        purchaseItemId: item.id,
        receivedAt: receipt.date,
        quantity: receipt.quantity,
        unitCost: receipt.unitCost,
      })
      .run()
  }

  const saleRows = [
    {
      externalId: 'seed-sale-oz-a',
      accountId: refs.ozonAccount.id,
      productId: refs.productA.id,
      date: '2026-12-05',
      quantity: 2,
      unitPrice: 150000,
      expenses: [
        ['commission', 30000],
        ['logistics', 10000],
        ['advertising', 15000],
      ] as const,
    },
    {
      externalId: 'seed-sale-wb-a',
      accountId: refs.wbAccount.id,
      productId: refs.productA.id,
      date: '2026-12-06',
      quantity: 1,
      unitPrice: 150000,
      expenses: [
        ['commission', 15000],
        ['logistics', 5000],
        ['advertising', 10000],
      ] as const,
    },
    {
      externalId: 'seed-sale-oz-b',
      accountId: refs.ozonAccount.id,
      productId: refs.productB.id,
      date: '2026-12-07',
      quantity: 2,
      unitPrice: 120000,
      expenses: [
        ['commission', 24000],
        ['logistics', 12000],
        ['advertising', 8000],
      ] as const,
    },
  ]

  for (const sale of saleRows) {
    const inserted = requireRow(
      tx
        .insert(sales)
        .values({
          accountId: sale.accountId,
          productId: sale.productId,
          externalId: sale.externalId,
          soldAt: sale.date,
          quantity: sale.quantity,
          unitPrice: sale.unitPrice,
          status: 'active',
          origin: 'import',
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get(),
      'продажа',
    )
    tx.insert(expenses)
      .values(
        sale.expenses.map(([categoryCode, amount]) => ({
          accountId: sale.accountId,
          categoryCode,
          productId: sale.productId,
          saleId: inserted.id,
          occurredAt: sale.date,
          amount,
          status: 'active',
          origin: 'import',
          createdAt: now,
          updatedAt: now,
        })),
      )
      .run()
  }

  recalculateProduct(tx, refs.productA.id)
  recalculateProduct(tx, refs.productB.id)
}

export const seedIfEmpty = (app: AppDb): void => {
  const existing = app.db.select({ value: count() }).from(products).get()
  if ((existing?.value ?? 0) > 0) return
  app.db.transaction((tx) => {
    const refs = insertReference(tx)
    insertBaseline(tx, refs)
  })
}

export const clearOperationalData = (app: AppDb): void => {
  app.sqlite.exec(`
    DELETE FROM financial_entries;
    DELETE FROM fifo_allocations;
    DELETE FROM expenses;
    DELETE FROM sale_returns;
    DELETE FROM sales;
    DELETE FROM inventory_lots;
    DELETE FROM purchase_receipt_items;
    DELETE FROM purchase_receipts;
    DELETE FROM raw_payloads;
    DELETE FROM sync_runs;
    DELETE FROM marketplace_fee_mappings;
    DELETE FROM marketplace_listings;
    DELETE FROM products;
    DELETE FROM expense_categories;
    DELETE FROM marketplace_accounts;
    DELETE FROM marketplaces;
  `)
}

export const resetToBaseline = (app: AppDb): void => {
  clearOperationalData(app)
  seedIfEmpty(app)
}
