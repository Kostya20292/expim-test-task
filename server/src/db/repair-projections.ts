import { recalculateProduct } from '../modules/finance/recalc.service'
import { queryAll } from '../shared/sql'
import type { AppDb } from './client'

export const repairProjections = (app: AppDb) => {
  app.db.transaction((tx) => {
    if (app.sqlite.pragma('user_version', { simple: true }) !== 0) return

    const affectedProducts = queryAll<{ id: number }>(
      app,
      `
      SELECT s.product_id AS id
      FROM sale_returns r
      JOIN sales s ON s.id = r.sale_id
      WHERE r.restock = 1 AND r.status = 'active' AND s.status = 'active'
        AND r.returned_at <= s.sold_at AND s.product_id IS NOT NULL
      UNION
      SELECT product_id AS id
      FROM expenses
      WHERE status = 'active' AND sale_id IS NULL AND account_id IS NOT NULL AND product_id IS NOT NULL
      `,
    )

    for (const product of affectedProducts) recalculateProduct(tx, product.id)
    app.sqlite.pragma('user_version = 1')
  })
}
