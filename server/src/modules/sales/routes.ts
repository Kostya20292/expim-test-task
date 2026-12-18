import { Router } from 'express'
import { createSaleSchema, salesQuerySchema } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { products } from '../../db/schema'
import { eq } from 'drizzle-orm'
import { AppError } from '../../shared/errors'
import { parseInput, readId } from '../../shared/parse'
import { createSale, deleteSale, getSale, listSales } from './service'

export const salesRouter = (app: AppDb) => {
  const router = Router()
  router.get('/sales', (req, res) => {
    const query = parseInput(salesQuerySchema, req.query)
    res.json({ items: listSales(app, query) })
  })
  router.get('/sales/:id', (req, res) => {
    res.json(getSale(app, readId(req.params.id)))
  })
  router.post('/sales', (req, res) => {
    const body = parseInput(createSaleSchema, req.body)
    const product = app.db.select().from(products).where(eq(products.id, body.productId)).get()
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Товар не найден')
    res.status(201).json(createSale(app, body))
  })
  router.delete('/sales/:id', (req, res) => {
    deleteSale(app, readId(req.params.id))
    res.status(204).send()
  })
  return router
}
