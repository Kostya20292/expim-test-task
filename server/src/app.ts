import express, { type ErrorRequestHandler } from 'express'
import type { AppDb } from './db/client'
import { adminRouter } from './modules/admin/routes'
import { analyticsRouter } from './modules/analytics/routes'
import { catalogRouter } from './modules/catalog/routes'
import { integrationsRouter } from './modules/integrations/routes'
import { inventoryRouter } from './modules/inventory/routes'
import { purchasingRouter } from './modules/purchasing/routes'
import { salesRouter } from './modules/sales/routes'
import { AppError } from './shared/errors'

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
    })
    return
  }
  console.error(error)
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Внутренняя ошибка' } })
}

export const createApp = (appDb: AppDb) => {
  const app = express()
  app.use(express.json())
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })
  app.use('/api', catalogRouter(appDb))
  app.use('/api', purchasingRouter(appDb))
  app.use('/api', salesRouter(appDb))
  app.use('/api', inventoryRouter(appDb))
  app.use('/api', analyticsRouter(appDb))
  app.use('/api', integrationsRouter(appDb))
  app.use('/api', adminRouter(appDb))
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Не найдено' } })
  })
  app.use(errorHandler)
  return app
}
