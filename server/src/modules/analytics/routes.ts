import { Router } from 'express'
import { breakdownQuerySchema, periodQuerySchema } from '@expim/shared'
import type { AppDb } from '../../db/client'
import { parseInput } from '../../shared/parse'
import { getBreakdown, getDaily, getExpensesReport, getPnl, getReportPeriod, getSummary } from './service'

export const analyticsRouter = (app: AppDb) => {
  const router = Router()
  router.get('/reports/period', (_req, res) => {
    res.json(getReportPeriod(app))
  })
  router.get('/reports/summary', (req, res) => {
    const query = parseInput(periodQuerySchema, req.query)
    res.json(getSummary(app, query.from, query.to))
  })
  router.get('/reports/pnl', (req, res) => {
    const query = parseInput(periodQuerySchema, req.query)
    res.json(getPnl(app, query.from, query.to))
  })
  router.get('/reports/expenses', (req, res) => {
    const query = parseInput(periodQuerySchema, req.query)
    res.json(getExpensesReport(app, query.from, query.to))
  })
  router.get('/reports/daily', (req, res) => {
    const query = parseInput(periodQuerySchema, req.query)
    res.json(getDaily(app, query.from, query.to))
  })
  router.get('/reports/breakdown', (req, res) => {
    const query = parseInput(breakdownQuerySchema, req.query)
    res.json(getBreakdown(app, query))
  })
  return router
}
