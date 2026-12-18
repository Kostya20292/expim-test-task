import type { ReportPeriod } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { endOfMonth, format, startOfMonth, subDays, subMonths } from 'date-fns'
import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { apiFetch } from './api'

const iso = (date: Date) => format(date, 'yyyy-MM-dd')

const periodPresets = () => {
  const today = new Date()
  const month = {
    id: 'month',
    label: 'Текущий месяц',
    from: iso(startOfMonth(today)),
    to: iso(endOfMonth(today)),
  }
  return {
    month,
    ranges: [
      month,
      {
        id: 'prev',
        label: 'Прошлый месяц',
        from: iso(startOfMonth(subMonths(today, 1))),
        to: iso(endOfMonth(subMonths(today, 1))),
      },
      { id: '7', label: '7 дней', from: iso(subDays(today, 6)), to: iso(today) },
      { id: '30', label: '30 дней', from: iso(subDays(today, 29)), to: iso(today) },
    ],
  }
}

const overlapsMonth = (period: ReportPeriod, month: { from: string; to: string }) =>
  period.from <= month.to && period.to >= month.from

const usePeriodState = () => {
  const [params, setParams] = useSearchParams()
  const { month, ranges } = periodPresets()
  const mode = params.get('period')
  const isDefault = mode === null && !params.get('from') && !params.get('to')
  const bounds = useQuery({
    queryKey: ['report-period'],
    queryFn: () => apiFetch<ReportPeriod | null>('/api/reports/period'),
    enabled: mode === 'all' || isDefault,
  })
  const monthIsEmpty =
    isDefault && bounds.isSuccess && bounds.data !== null && !overlapsMonth(bounds.data, month)
  const all = mode === 'all' || monthIsEmpty
  const resolved = mode === 'all' ? bounds.isSuccess : !isDefault || !bounds.isPending
  const from = (all && bounds.data?.from) || (!all && params.get('from')) || month.from
  const to = (all && bounds.data?.to) || (!all && params.get('to')) || month.to
  const active = all
    ? 'all'
    : mode === 'custom'
      ? mode
      : (ranges.find((preset) => preset.from === from && preset.to === to)?.id ?? 'custom')

  useEffect(() => {
    if (!resolved) return
    const switchToAll = all && mode !== 'all'
    if (!switchToAll && params.get('from') === from && params.get('to') === to) return
    const next = new URLSearchParams(params)
    if (switchToAll) next.set('period', 'all')
    next.set('from', from)
    next.set('to', to)
    setParams(next, { replace: true })
  }, [all, from, mode, params, resolved, setParams, to])

  const setPeriod = (nextFrom: string, nextTo: string) => {
    if (!nextFrom || !nextTo) return
    setParams({ period: 'custom', from: nextFrom, to: nextTo })
  }

  const selectPreset = (id: string) => {
    if (id === 'all') {
      setParams({ period: 'all' })
      return
    }
    const preset = ranges.find((item) => item.id === id)
    if (preset) {
      setParams({ from: preset.from, to: preset.to })
      return
    }
    setPeriod(from, to)
  }

  const search = new URLSearchParams({ from, to })
  if (mode === 'all' || mode === 'custom') search.set('period', mode)

  return {
    from,
    to,
    active,
    ranges,
    selectPreset,
    setPeriod,
    search: search.toString(),
    isLoading: !resolved,
    error: mode === 'all' ? bounds.error : null,
    retry: () => void bounds.refetch(),
  }
}

const PeriodContext = createContext<ReturnType<typeof usePeriodState> | null>(null)

export const PeriodProvider = ({ children }: { children: ReactNode }) => {
  const period = usePeriodState()
  return <PeriodContext.Provider value={period}>{children}</PeriodContext.Provider>
}

export const usePeriod = () => {
  const period = useContext(PeriodContext)
  if (!period) throw new Error('usePeriod вне оболочки')
  return period
}
