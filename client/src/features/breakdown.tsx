import { calcMarginPct, formatDate, formatMoney, type BreakdownResponse } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { apiFetch } from '../shared/api'
import { usePeriod } from '../shared/period'
import { Modal, QueryNotice, type BreakdownRequest } from '../shared/ui'

const loadBreakdown = (request: BreakdownRequest, from: string, to: string) => {
  const params = new URLSearchParams({ from, to, metric: request.metric })
  if (request.productId !== undefined) params.set('productId', String(request.productId ?? 'none'))
  if (request.marketplace !== undefined) params.set('marketplace', request.marketplace ?? 'none')
  if (request.category) params.set('category', request.category)
  return apiFetch<BreakdownResponse>(`/api/reports/breakdown?${params}`)
}

export const BreakdownPanel = ({
  request,
  onClose,
}: {
  request: BreakdownRequest | null
  onClose: () => void
}) => {
  const { from, to, search } = usePeriod()
  const query = useQuery({
    queryKey: ['breakdown', request, from, to],
    queryFn: () => loadBreakdown(request!, from, to),
    enabled: request !== null,
  })
  const revenue = query.data?.groups.find((group) => group.key === 'revenue')?.total ?? 0
  const profit = query.data?.total ?? 0
  const margin = calcMarginPct(profit, revenue)

  return (
    <Modal open={request !== null} title={request?.title ?? 'Детализация'} onClose={onClose} sheet>
      {request ? (
        <QueryNotice
          isLoading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
        >
          <p className="mb-4 text-sm text-stone-600">
            {formatDate(from)} – {formatDate(to)}.{' '}
            {request.showMargin ? (
              <>
                Маржа{' '}
                <strong className="num">
                  {margin === null ? '—' : `${margin.toLocaleString('ru-RU')} %`}
                </strong>
                {' · '}прибыль {formatMoney(profit)} / выручка {formatMoney(revenue)}
              </>
            ) : (
              <>
                Итог <strong className="num">{formatMoney(profit)}</strong>
              </>
            )}
          </p>
          {query.data?.groups.length === 0 ? (
            <p className="text-sm text-stone-500">По этому показателю нет проводок.</p>
          ) : null}
          <div className="grid gap-5">
            {query.data?.groups.map((group) => (
              <section key={group.key}>
                <h2 className="flex items-baseline justify-between gap-3 border-b border-line pb-1 text-base">
                  <span>{group.label}</span>
                  <span className={`num ${group.total < 0 ? 'text-rust' : ''}`}>
                    {group.total > 0 ? '+' : ''}
                    {formatMoney(group.total)}
                  </span>
                </h2>
                <ul className="mt-2 grid gap-2">
                  {group.entries.map((entry) => (
                    <li key={entry.id} className="grid grid-cols-[5.5rem_1fr_auto] gap-3 text-sm">
                      <span className="text-stone-500">{formatDate(entry.date)}</span>
                      <span>
                        {entry.source.label}
                        {entry.product ? ` · ${entry.product.name}` : ''}
                        {entry.marketplace ? ` · ${entry.marketplace.name}` : ''}
                        {entry.source.lot?.purchaseId
                          ? ` · поступление №${entry.source.lot.purchaseId}`
                          : ''}
                        {entry.source.saleId ? (
                          <>
                            {' '}
                            <Link
                              className="underline"
                              to={`/sales?${search}&sale=${entry.source.saleId}`}
                              onClick={onClose}
                            >
                              открыть
                            </Link>
                          </>
                        ) : null}
                      </span>
                      <span className={`num ${entry.amount < 0 ? 'text-rust' : ''}`}>
                        {entry.amount > 0 ? '+' : ''}
                        {formatMoney(entry.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </QueryNotice>
      ) : null}
    </Modal>
  )
}
