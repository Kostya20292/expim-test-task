import { formatDate, formatMoney, type SaleDetails } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../shared/api'
import { Modal, QueryNotice } from '../shared/ui'

export const SaleDetailsDialog = ({
  saleId,
  onClose,
}: {
  saleId: number | null
  onClose: () => void
}) => {
  const query = useQuery({
    queryKey: ['sale', saleId],
    queryFn: () => apiFetch<SaleDetails>(`/api/sales/${saleId}`),
    enabled: saleId !== null,
  })
  const sale = query.data?.sale
  return (
    <Modal
      open={saleId !== null}
      title={sale ? `Продажа ${formatDate(sale.date)}` : 'Продажа'}
      onClose={onClose}
      sheet
    >
      <QueryNotice
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {query.data ? <SaleCalculation {...query.data} /> : null}
      </QueryNotice>
    </Modal>
  )
}

const SaleCalculation = ({ sale, pnl, allocations, returns, expenses }: SaleDetails) => {
  const restoredCost = returns.reduce((total, item) => total + item.restoredCost, 0)
  const exclusion =
    sale.status === 'cancelled'
      ? 'Продажа отменена и не участвует в отчётах.'
      : sale.product === null
        ? 'Товар не сопоставлен. Продажа не участвует в отчётах.'
        : null

  return (
    <div className="grid gap-5">
      <p>
        {sale.marketplace.name} · {sale.product?.name ?? sale.unmappedArticle ?? 'Без товара'} ·{' '}
        {sale.quantity} шт.
        {sale.hasShortage ? ' · себестоимость оценочная' : ''}
      </p>
      {exclusion ? (
        <p>{exclusion}</p>
      ) : (
        <>
          <section>
            <h2 className="mb-2 text-base">Итог по сделке за всё время</h2>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Stat label="Выручка после возвратов" value={pnl.revenue} />
              <Stat label="Себестоимость после возвратов" value={pnl.cogs} />
              <Stat label="Расходы площадки" value={pnl.expenses} />
              <Stat label="Прибыль" value={pnl.profit} />
            </dl>
          </section>
          <section>
            <h2 className="mb-2 text-base">Первоначальная продажа</h2>
            <p className="mb-2 text-sm">
              Выручка до возвратов: {formatMoney(pnl.revenue + pnl.refunds)}.
            </p>
            <h3 className="text-sm font-medium">
              Списание по FIFO: {formatMoney(pnl.cogs + restoredCost)}
            </h3>
            {allocations.length > 0 ? (
              <ul className="grid gap-1 text-sm">
                {allocations.map((item) => (
                  <li key={item.lotId ?? 'estimated'}>
                    {item.isEstimated || !item.receivedAt
                      ? 'Оценочное списание'
                      : `Партия от ${formatDate(item.receivedAt)}`}
                    {' · '}
                    {item.quantity} × {formatMoney(item.unitCost)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">Списаний нет.</p>
            )}
          </section>
          {returns.length > 0 ? (
            <section>
              <h2 className="mb-2 text-base">Возвраты</h2>
              <ul className="grid gap-2 text-sm">
                {returns.map((item) => (
                  <li key={item.id}>
                    <p>
                      {formatDate(item.date)} · {item.quantity} шт.{' '}
                      {item.restock ? '· с возвратом на склад' : '· без возврата на склад'}
                    </p>
                    <p>
                      Возврат выручки: {formatMoney(-item.refundAmount)} · Восстановление
                      себестоимости: {formatMoney(item.restoredCost)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <h2 className="mb-2 text-base">Расходы</h2>
            {expenses.length > 0 ? (
              <ul className="grid gap-1 text-sm">
                {expenses.map((item) => (
                  <li key={item.id}>
                    {formatDate(item.date)} · {item.categoryName}: {formatMoney(item.amount)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">Расходов нет.</p>
            )}
          </section>
        </>
      )}
    </div>
  )
}

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div>
    <dt className="text-stone-500">{label}</dt>
    <dd className="num text-lg">{formatMoney(value)}</dd>
  </div>
)
