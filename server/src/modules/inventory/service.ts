import type { InventoryResponse } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { queryAll, queryOne } from '../../shared/sql'

type LotRow = {
  product_id: number
  sku: string
  name: string
  lot_id: number
  purchase_id: number | null
  received_at: string
  initial_quantity: number
  unit_cost: number
  remaining: number
}

const lotsSql = `
SELECT
  p.id AS product_id,
  p.sku,
  p.name,
  l.id AS lot_id,
  pri.receipt_id AS purchase_id,
  l.received_at,
  l.quantity AS initial_quantity,
  l.unit_cost,
  l.quantity - COALESCE((
    SELECT SUM(fa.quantity) FROM fifo_allocations fa
    WHERE fa.lot_id = l.id AND fa.allocated_at <= :asOf
  ), 0) AS remaining
FROM inventory_lots l
JOIN products p ON p.id = l.product_id
LEFT JOIN purchase_receipt_items pri ON pri.id = l.purchase_item_id
WHERE l.received_at <= :asOf
ORDER BY p.name, l.received_at, l.id
`

export const getInventory = (app: AppDb, asOf: string): InventoryResponse => {
  const rows = queryAll<LotRow>(app, lotsSql, { asOf })
  const byProduct = new Map<number, InventoryResponse['products'][number]>()
  for (const row of rows) {
    if (row.remaining <= 0) continue
    const current = byProduct.get(row.product_id) ?? {
      productId: row.product_id,
      sku: row.sku,
      name: row.name,
      quantity: 0,
      value: 0,
      avgUnitCost: 0,
      lots: [],
    }
    const value = row.remaining * row.unit_cost
    current.quantity += row.remaining
    current.value += value
    current.lots.push({
      lotId: row.lot_id,
      purchaseId: row.purchase_id,
      receivedAt: row.received_at,
      initialQuantity: row.initial_quantity,
      remaining: row.remaining,
      unitCost: row.unit_cost,
      value,
    })
    byProduct.set(row.product_id, current)
  }
  const products = [...byProduct.values()].map((product) => ({
    ...product,
    avgUnitCost: product.quantity === 0 ? 0 : Math.round(product.value / product.quantity),
  }))
  return {
    asOf,
    totalQuantity: products.reduce((sum, product) => sum + product.quantity, 0),
    totalValue: products.reduce((sum, product) => sum + product.value, 0),
    products,
  }
}

export const getAvailable = (app: AppDb, productId: number, date: string): { available: number } => {
  const row = queryOne<{ available: number }>(
    app,
    `SELECT COALESCE(SUM(
        l.quantity - COALESCE((
          SELECT SUM(fa.quantity) FROM fifo_allocations fa
          WHERE fa.lot_id = l.id AND fa.allocated_at <= :date
        ), 0)
      ), 0) AS available
      FROM inventory_lots l
      WHERE l.product_id = :productId AND l.received_at <= :date`,
    { productId, date },
  )
  return { available: row?.available ?? 0 }
}
