import { Router } from 'express'
import { createPurchaseSchema, periodQuerySchema } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { parseInput, readId } from '../../shared/parse'
import { createPurchase, deletePurchase, listPurchases } from './service'

export const purchasingRouter = (app: AppDb) => {
  const router = Router()
  router.get('/purchases', (req, res) => {
    const query = parseInput(periodQuerySchema, req.query)
    res.json({ items: listPurchases(app, query.from, query.to) })
  })
  router.post('/purchases', (req, res) => {
    const body = parseInput(createPurchaseSchema, req.body)
    res.status(201).json(createPurchase(app, body))
  })
  router.delete('/purchases/:id', (req, res) => {
    deletePurchase(app, readId(req.params.id))
    res.status(204).send()
  })
  return router
}
