import { Router } from 'express'
import { createProductSchema, mapListingSchema } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { parseInput, readId } from '../../shared/parse'
import { createProduct, getCatalog, listUnmappedListings, mapListing } from './service'

export const catalogRouter = (app: AppDb) => {
  const router = Router()
  router.get('/catalog', (_req, res) => {
    res.json(getCatalog(app))
  })
  router.post('/products', (req, res) => {
    const body = parseInput(createProductSchema, req.body)
    res.status(201).json(createProduct(app, body))
  })
  router.get('/listings/unmapped', (_req, res) => {
    res.json({ items: listUnmappedListings(app) })
  })
  router.post('/listings/:id/map', (req, res) => {
    const body = parseInput(mapListingSchema, req.body)
    mapListing(app, readId(req.params.id), body.productId)
    res.status(204).send()
  })
  return router
}
