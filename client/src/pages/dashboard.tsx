import {
  formatDate,
  formatMoney,
  type DailyReport,
  type ExpensesReport,
  type MarketplaceCode,
  type Metric,
  type PnlResponse,
  type PnlRow,
  type SummaryResponse,
} from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { apiFetch } from '../shared/api'
import { usePeriod } from '../shared/period'
import {
  MoneyButton,
  QueryNotice,
  ScrollableTable,
  useUi,
  type BreakdownRequest,
} from '../shared/ui'

export const DashboardPage = () => {
  const { from, to, search } = usePeriod()
  const ui = useUi()
  const summary = useQuery({
    queryKey: ['summary', from, to],
    queryFn: () => apiFetch<SummaryResponse>(`/api/reports/summary?from=${from}&to=${to}`),
  })
  const pnl = useQuery({
    queryKey: ['pnl', from, to],
    queryFn: () => apiFetch<PnlResponse>(`/api/reports/pnl?from=${from}&to=${to}`),
  })
  const expenses = useQuery({
    queryKey: ['expenses', from, to],
    queryFn: () => apiFetch<ExpensesReport>(`/api/reports/expenses?from=${from}&to=${to}`),
  })
  const daily = useQuery({
    queryKey: ['daily', from, to],
    queryFn: () => apiFetch<DailyReport>(`/api/reports/daily?from=${from}&to=${to}`),
  })
  const data = summary.data
  const hasFinancialData = data?.hasFinancialEntries === true

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <h1 className="text-2xl">Обзор</h1>
      <QueryNotice
        isLoading={summary.isLoading}
        error={summary.error}
        onRetry={() => void summary.refetch()}
      >
        {data ? (
          <>
            {!data.hasOperations ? (
              <p className="rounded-lg border border-dashed border-line bg-card px-4 py-3 text-sm">
                В выбранном периоде нет операций. Остатки показаны на конец периода.
              </p>
            ) : !hasFinancialData ? (
              <p className="rounded-lg border border-line bg-card px-4 py-3 text-sm">
                За выбранный период нет операций, влияющих на прибыль.
              </p>
            ) : null}
            {data.warnings.shortageSales > 0 ? (
              <p
                className="rounded-lg border border-rust/30 bg-white px-4 py-3 text-sm"
                role="status"
              >
                Продаж с оценочной себестоимостью: {data.warnings.shortageSales}.{' '}
                <Link to={`/sales?${search}`} className="underline">
                  Открыть продажи
                </Link>
              </p>
            ) : null}
            {data.warnings.unmappedOperations > 0 ? (
              <p
                className="rounded-lg border border-amber-300 bg-white px-4 py-3 text-sm"
                role="status"
              >
                {data.warnings.unmappedOperations} операций без сопоставленного товара. Они не
                входят в прибыль.{' '}
                <Link to={`/integrations?${search}`} className="underline">
                  Сопоставить
                </Link>
              </p>
            ) : null}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
              <Kpi
                title="Выручка"
                hint={`${data.unitsSold} шт., ${data.salesCount} продаж`}
                value={formatMoney(data.revenue)}
                onClick={() => ui.openBreakdown({ metric: 'revenue', title: 'Выручка' })}
                label="Детализация выручки"
              />
              <Kpi
                title="Прибыль"
                value={formatMoney(data.profit)}
                negative={data.profit < 0}
                onClick={() => ui.openBreakdown({ metric: 'profit', title: 'Прибыль' })}
                label="Детализация прибыли"
              />
              <Kpi
                title="Маржа"
                value={formatMargin(data.marginPct)}
                negative={(data.marginPct ?? 0) < 0}
                onClick={() =>
                  ui.openBreakdown({ metric: 'profit', title: 'Маржа', showMargin: true })
                }
                label="Детализация маржи"
              />
              <Kpi
                title="Расходы"
                hint={
                  <MoneyButton
                    value={data.cogs}
                    label="Детализация себестоимости"
                    prefix="Себестоимость: "
                    onClick={() => ui.openBreakdown({ metric: 'cogs', title: 'Себестоимость' })}
                  />
                }
                value={formatMoney(data.expenses)}
                onClick={() => ui.openBreakdown({ metric: 'expenses', title: 'Расходы' })}
                label="Детализация расходов"
              />
              <Kpi
                title="В остатках"
                hint={`${data.inventory.quantity} шт. на ${formatDate(data.inventory.asOf)}`}
                value={formatMoney(data.inventory.value)}
                href={`/inventory?${search}`}
                label="Детализация остатков"
              />
            </div>
          </>
        ) : null}
      </QueryNotice>
      {hasFinancialData ? (
        <>
          <section className="min-w-0 rounded-xl border border-line bg-card p-4">
            <h2 className="mb-3 text-lg">Выручка и прибыль по дням</h2>
            <QueryNotice
              isLoading={daily.isLoading}
              error={daily.error}
              onRetry={() => void daily.refetch()}
            >
              {daily.data ? <FinanceChart {...daily.data} /> : null}
            </QueryNotice>
          </section>
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <section className="min-w-0 rounded-xl border border-line bg-card p-4">
              <h2 className="mb-3 text-lg">Прибыль по товарам</h2>
              <QueryNotice
                isLoading={pnl.isLoading}
                error={pnl.error}
                onRetry={() => void pnl.refetch()}
              >
                <PnlTable dimension="product" rows={pnl.data?.byProduct ?? []} />
              </QueryNotice>
            </section>
            <div className="grid min-w-0 grid-cols-1 gap-4">
              <section className="min-w-0 rounded-xl border border-line bg-card p-4">
                <h2 className="mb-3 text-lg">Площадки</h2>
                <QueryNotice
                  isLoading={pnl.isLoading}
                  error={pnl.error}
                  onRetry={() => void pnl.refetch()}
                >
                  <PnlTable dimension="marketplace" rows={pnl.data?.byMarketplace ?? []} />
                </QueryNotice>
              </section>
              <section className="min-w-0 rounded-xl border border-line bg-card p-4">
                <h2 className="mb-3 text-lg">Где расходы</h2>
                <QueryNotice
                  isLoading={expenses.isLoading}
                  error={expenses.error}
                  onRetry={() => void expenses.refetch()}
                >
                  <ExpenseMatrix rows={expenses.data?.rows ?? []} />
                </QueryNotice>
              </section>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

const financeSeries = [
  { key: 'revenue', label: 'Выручка', color: '#0f6e56' },
  { key: 'profit', label: 'Прибыль', color: '#a65b18', dash: '6 4' },
] as const

const FinanceChart = ({ days, hasGaps }: DailyReport) => (
  <>
    {hasGaps ? (
      <p className="mb-3 text-sm text-stone-600">Показаны только дни с финансовыми операциями.</p>
    ) : null}
    <ul
      className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-700"
      aria-label="Ряды графика"
    >
      {financeSeries.map((series) => (
        <li key={series.key} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="w-6 border-t-[3px]"
            style={{
              borderColor: series.color,
              borderStyle: 'dash' in series ? 'dashed' : 'solid',
            }}
          />
          {series.label}
        </li>
      ))}
    </ul>
    <LineChart
      data={days}
      responsive
      style={{ width: '100%', height: 260 }}
      margin={{ top: 8, right: 20, bottom: 4, left: 0 }}
      accessibilityLayer
    >
      <CartesianGrid stroke="#e4ddd0" vertical={false} />
      <XAxis
        dataKey="date"
        tickFormatter={(value: string) => hasGaps ? formatDate(value) : formatDate(value).slice(0, 5)}
        tick={{ fontSize: 12 }}
        minTickGap={24}
      />
      <YAxis
        tickFormatter={(value: number) => formatMoney(value)}
        tick={{ fontSize: 12 }}
        width={80}
      />
      <Tooltip
        labelFormatter={(value) => formatDate(String(value))}
        formatter={(value) => formatMoney(Number(value ?? 0))}
        isAnimationActive={false}
      />
      <ReferenceLine y={0} stroke="#a8a29e" />
      {financeSeries.map((series) => (
        <Line
          key={series.key}
          type="linear"
          dataKey={series.key}
          name={series.label}
          stroke={series.color}
          strokeDasharray={'dash' in series ? series.dash : undefined}
          strokeWidth={2.5}
          dot={days.length <= 1}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      ))}
    </LineChart>
  </>
)

const formatMargin = (value: number | null) =>
  value === null ? '—' : `${value.toLocaleString('ru-RU')} %`

const pnlMetrics: { metric: Metric; label: string; detail: string }[] = [
  { metric: 'revenue', label: 'Выручка', detail: 'выручки' },
  { metric: 'cogs', label: 'Себестоимость', detail: 'себестоимости' },
  { metric: 'expenses', label: 'Расходы', detail: 'расходов' },
  { metric: 'profit', label: 'Прибыль', detail: 'прибыли' },
]

const PnlTable = ({
  rows,
  dimension,
}: {
  rows: PnlRow[]
  dimension: 'product' | 'marketplace'
}) => {
  const { openBreakdown } = useUi()
  const byProduct = dimension === 'product'
  return (
    <ScrollableTable label={byProduct ? 'Показатели по товарам' : 'Показатели по площадкам'}>
      <table className="w-full min-w-[32rem] text-sm [&_td]:px-2 [&_th]:px-2">
        <thead>
          <tr className="border-b border-line text-left text-stone-500">
            <th scope="col" className="py-2">
              {byProduct ? 'Товар' : 'Площадка'}
            </th>
            {pnlMetrics.map(({ metric, label }) => (
              <th key={metric} scope="col">
                {label}
              </th>
            ))}
            <th scope="col">Маржа</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const name = byProduct
              ? (row.productName ?? 'Без товара')
              : (row.marketplaceName ?? 'Без площадки')
            const filter = byProduct
              ? { productId: row.productId }
              : { marketplace: row.marketplaceCode }
            const handleOpen = (request: BreakdownRequest) =>
              openBreakdown({ ...request, ...filter })
            return (
              <tr
                key={(byProduct ? row.productId : row.marketplaceCode) ?? 'none'}
                className="border-b border-line/70"
              >
                <th scope="row" className="py-2 text-left font-medium">
                  {name}
                </th>
                {pnlMetrics.map(({ metric, label, detail }) => (
                  <td key={metric}>
                    <MoneyButton
                      value={row[metric]}
                      label={`Детализация ${detail}, ${name}`}
                      onClick={() => handleOpen({ metric, title: `${label} · ${name}` })}
                    />
                  </td>
                ))}
                <td className={`num ${(row.marginPct ?? 0) < 0 ? 'text-rust' : ''}`}>
                  <button
                    type="button"
                    className="underline-offset-2 hover:underline"
                    aria-label={`Детализация маржи, ${name}`}
                    onClick={() =>
                      handleOpen({ metric: 'profit', title: `Маржа · ${name}`, showMargin: true })
                    }
                  >
                    {formatMargin(row.marginPct)}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </ScrollableTable>
  )
}

const Kpi = ({
  title,
  value,
  hint,
  onClick,
  label,
  negative,
  href,
}: {
  title: string
  value: string
  hint?: ReactNode
  onClick?: () => void
  label?: string
  negative?: boolean
  href?: string
}) => (
  <article className="rounded-xl border border-line bg-card px-4 py-3">
    <h2 className="text-sm text-stone-500">{title}</h2>
    {onClick && label ? (
      <button
        type="button"
        className={`num mt-1 text-2xl ${negative ? 'text-rust' : ''}`}
        onClick={onClick}
        aria-label={label}
      >
        {value}
      </button>
    ) : href ? (
      <Link
        to={href}
        aria-label={label}
        className="num mt-1 inline-block text-2xl underline-offset-2 hover:underline"
      >
        {value}
      </Link>
    ) : (
      <p className={`num mt-1 text-2xl ${negative ? 'text-rust' : ''}`}>{value}</p>
    )}
    {hint ? <p className="mt-1 text-xs text-stone-500">{hint}</p> : null}
  </article>
)

const ExpenseMatrix = ({ rows }: { rows: ExpensesReport['rows'] }) => {
  const { openBreakdown } = useUi()
  const categories = new Map(rows.map((row) => [row.categoryCode, row.categoryName]))
  const columns: { code: MarketplaceCode | null; label: string }[] = [
    { code: 'ozon', label: 'Ozon' },
    { code: 'wb', label: 'WB' },
  ]
  if (rows.some((row) => row.marketplaceCode === null))
    columns.push({ code: null, label: 'Без площадки' })
  const amount = (category: string, marketplace: MarketplaceCode | null) =>
    rows.find((row) => row.categoryCode === category && row.marketplaceCode === marketplace)
      ?.amount ?? 0
  if (categories.size === 0) return <p className="text-sm text-stone-500">Расходов нет</p>
  return (
    <ScrollableTable label="Расходы по категориям и площадкам">
      <table className="w-full min-w-[16rem] text-sm [&_td]:px-2 [&_th]:px-2">
        <thead>
          <tr className="border-b border-line text-left text-stone-500">
            <th scope="col" className="py-2">
              Категория
            </th>
            {columns.map(({ code, label }) => (
              <th key={code ?? 'none'} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...categories].map(([category, name]) => (
            <tr key={category} className="border-b border-line/70">
              <th scope="row" className="py-2 text-left font-medium">
                {name}
              </th>
              {columns.map(({ code, label }) => (
                <td key={code ?? 'none'}>
                  <MoneyButton
                    value={amount(category, code)}
                    label={`Детализация расходов: ${name}, ${label}`}
                    onClick={() =>
                      openBreakdown({
                        metric: 'expenses',
                        category,
                        marketplace: code,
                        title: `${name} · ${label}`,
                      })
                    }
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  )
}
