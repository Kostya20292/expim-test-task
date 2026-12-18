import type { CatalogResponse } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { NavLink, Outlet } from 'react-router'
import { OperationDialogs } from '../features/forms'
import { apiFetch } from '../shared/api'
import { PeriodProvider, usePeriod } from '../shared/period'
import { QueryNotice, UiProvider, useUi } from '../shared/ui'

const links = [
  { to: '/', label: 'Обзор' },
  { to: '/sales', label: 'Продажи' },
  { to: '/purchases', label: 'Поступления' },
  { to: '/inventory', label: 'Остатки' },
  { to: '/integrations', label: 'Интеграции' },
]

export const Shell = () => (
  <PeriodProvider>
    <UiProvider>
      <ShellFrame />
    </UiProvider>
  </PeriodProvider>
)

const ShellFrame = () => {
  const { from, to, active, ranges, selectPreset, setPeriod, search, isLoading, error, retry } = usePeriod()
  const ui = useUi()
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiFetch<CatalogResponse>('/api/catalog'),
  })
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="bg-[#17202a] px-5 py-6 text-white">
        <p className="text-xs tracking-[0.22em] text-white/60">EXPIM</p>
        <p className="mt-2 text-lg leading-tight">Управленческая аналитика</p>
        <nav className="mt-8" aria-label="Разделы">
          <ul className="grid gap-1">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={{ pathname: link.to, search }}
                  end={link.to === '/'}
                  className={({ isActive }) =>
                    `block rounded-md px-3 py-2 ${isActive ? 'bg-white/15' : 'hover:bg-white/10'}`
                  }
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
          <search className="min-w-0">
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => event.preventDefault()}
              aria-label="Период"
            >
              <label className="grid gap-1 text-sm">
                Период
                <select
                  className="rounded-md border border-line bg-white px-3 py-2"
                  value={active}
                  onChange={(event) => selectPreset(event.target.value)}
                >
                  {ranges.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                  <option value="all">Весь период</option>
                  <option value="custom">Свой диапазон</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                С
                <input
                  className="rounded-md border border-line bg-white px-3 py-2"
                  type="date"
                  value={isLoading ? '' : from}
                  disabled={isLoading}
                  onChange={(event) => setPeriod(event.target.value, to)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                По
                <input
                  className="rounded-md border border-line bg-white px-3 py-2"
                  type="date"
                  value={isLoading ? '' : to}
                  disabled={isLoading}
                  onChange={(event) => setPeriod(from, event.target.value)}
                />
              </label>
            </form>
          </search>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-md border border-line bg-white px-3 py-2"
              onClick={ui.openPurchase}
            >
              + Поступление
            </button>
            <button
              type="button"
              className="rounded-md bg-pine px-3 py-2 text-white"
              onClick={ui.openSale}
            >
              + Продажа
            </button>
          </div>
        </header>
        <main className="px-5 py-6">
          <QueryNotice isLoading={isLoading} error={error} onRetry={retry}>
            <Outlet />
          </QueryNotice>
        </main>
      </div>
      <OperationDialogs catalog={catalog.data} />
    </div>
  )
}
