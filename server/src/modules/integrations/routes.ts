import { Router } from 'express'
import { syncRequestSchema } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { parseInput } from '../../shared/parse'
import { listSyncRuns, syncMarketplace } from './sync.service'

export const integrationsRouter = (app: AppDb) => {
  const router = Router()
  router.post('/integrations/sync', (req, res) => {
    const body = parseInput(syncRequestSchema, req.body)
    res.json(syncMarketplace(app, body.marketplace, body.scenario))
  })
  router.get('/integrations/runs', (_req, res) => {
    res.json({ items: listSyncRuns(app) })
  })
  return router
}
