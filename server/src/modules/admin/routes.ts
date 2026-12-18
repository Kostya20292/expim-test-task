import { Router } from 'express'
import type { AppDb } from '../../db/client'
import { resetToBaseline } from '../../db/seed'

export const adminRouter = (app: AppDb) => {
  const router = Router()
  router.post('/admin/reset', (_req, res) => {
    resetToBaseline(app)
    res.status(204).send()
  })
  return router
}
