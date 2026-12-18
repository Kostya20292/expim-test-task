import { Router } from 'express'
import { availableQuerySchema, inventoryQuerySchema } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { parseInput } from '../../shared/parse'
import { getAvailable, getInventory } from './service'

export const inventoryRouter = (app: AppDb) => {
  const router = Router()
  router.get('/inventory', (req, res) => {
    const query = parseInput(inventoryQuerySchema, req.query)
    res.json(getInventory(app, query.asOf))
  })
  router.get('/inventory/available', (req, res) => {
    const query = parseInput(availableQuerySchema, req.query)
    res.json(getAvailable(app, query.productId, query.date))
  })
  return router
}
