import { eq } from 'drizzle-orm'
import type { CreatePurchaseInput, Origin, PurchaseItem } from '@expim/shared'
import type { AppDb, DbTx } from '../../db/client'
import { inventoryLots, purchaseReceiptItems, purchaseReceipts } from '../../db/schema'
import { insertProduct, requireProduct } from '../catalog/service'
import { recalculateProduct } from '../finance/recalc.service'
import { AppError } from '../../shared/errors'
import { queryAll } from '../../shared/sql'

type PurchaseRow = {
  id: number
  date: string
  product_id: number
  sku: string
  product_name: string
  quantity: number
  unit_cost: number
  total: number
  origin: Origin
  consumed: number
}

const listSql = `
SELECT
  pr.id,
  pr.received_at AS date,
  p.id AS product_id,
  p.sku,
  p.name AS product_name,
  pri.quantity,
  pri.unit_cost,
  pri.quantity * pri.unit_cost AS total,
  pr.origin,
  COALESCE((SELECT SUM(fa.quantity) FROM fifo_allocations fa WHERE fa.lot_id = l.id), 0) AS consumed
FROM purchase_receipts pr
JOIN purchase_receipt_items pri ON pri.receipt_id = pr.id
JOIN products p ON p.id = pri.product_id
JOIN inventory_lots l ON l.purchase_item_id = pri.id
WHERE pr.received_at >= :from AND pr.received_at <= :to
ORDER BY pr.received_at DESC, pr.id DESC
`

export const listPurchases = (app: AppDb, from: string, to: string): PurchaseItem[] =>
  queryAll<PurchaseRow>(app, listSql, { from, to }).map((row) => {
    const remaining = row.quantity - row.consumed
    return {
      id: row.id,
      date: row.date,
      product: { id: row.product_id, sku: row.sku, name: row.product_name },
      quantity: row.quantity,
      unitCost: row.unit_cost,
      total: row.total,
      soldQuantity: row.consumed,
      remaining,
      remainingValue: remaining * row.unit_cost,
      origin: row.origin,
    }
  })

type PurchaseLine = { date: string; productId: number; quantity: number; unitCost: number }

const resolveProductId = (tx: DbTx, input: CreatePurchaseInput): number => {
  if (input.newProduct) return insertProduct(tx, input.newProduct).id
  if (input.productId === undefined) throw new AppError(400, 'VALIDATION_ERROR', 'Выберите товар')
  return requireProduct(tx, input.productId).id
}

export const createPurchase = (app: AppDb, input: CreatePurchaseInput): { id: number } =>
  app.db.transaction((tx) => {
    const productId = resolveProductId(tx, input)
    return insertPurchase(
      tx,
      { date: input.date, productId, quantity: input.quantity, unitCost: input.unitCost },
      'manual',
    )
  })

const insertPurchase = (tx: DbTx, input: PurchaseLine, origin: Origin): { id: number } => {
  const stamp = new Date().toISOString()
  const receipt = tx
    .insert(purchaseReceipts)
    .values({ receivedAt: input.date, origin, createdAt: stamp })
    .returning()
    .get()
  if (!receipt) throw new AppError(500, 'INTERNAL', 'Не удалось создать поступление')
  const item = tx
    .insert(purchaseReceiptItems)
    .values({
      receiptId: receipt.id,
      productId: input.productId,
      quantity: input.quantity,
      unitCost: input.unitCost,
    })
    .returning()
    .get()
  if (!item) throw new AppError(500, 'INTERNAL', 'Не удалось создать строку поступления')
  tx.insert(inventoryLots)
    .values({
      productId: input.productId,
      sourceType: 'purchase',
      purchaseItemId: item.id,
      receivedAt: input.date,
      quantity: input.quantity,
      unitCost: input.unitCost,
    })
    .run()
  recalculateProduct(tx, input.productId)
  return { id: receipt.id }
}

export const deletePurchase = (app: AppDb, id: number): void => {
  app.db.transaction((tx) => {
    const items = tx
      .select()
      .from(purchaseReceiptItems)
      .where(eq(purchaseReceiptItems.receiptId, id))
      .all()
    if (items.length === 0) throw new AppError(404, 'NOT_FOUND', 'Поступление не найдено')
    tx.delete(purchaseReceipts).where(eq(purchaseReceipts.id, id)).run()
    for (const item of items) recalculateProduct(tx, item.productId)
  })
}
