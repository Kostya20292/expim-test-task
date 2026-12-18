import { formatDate, formatMoney, type CatalogResponse, type SaleItem } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { SaleDetailsDialog } from '../features/sale-details'
import { apiFetch } from '../shared/api'
import { usePeriod } from '../shared/period'
import { Modal, QueryNotice, ScrollableTable, useUi } from '../shared/ui'

export const SalesPage = () => {
  const { from, to, search } = usePeriod()
  const ui = useUi()
  const [params, setParams] = useSearchParams()
  const [marketplace, setMarketplace] = useState('')
  const [productId, setProductId] = useState('')
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const saleParam = params.get('sale')
  const [openId, setOpenId] = useState<number | null>(saleParam ? Number(saleParam) : null)
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiFetch<CatalogResponse>('/api/catalog'),
  })

  useEffect(() => {
    if (saleParam) setOpenId(Number(saleParam))
  }, [saleParam])

  const query = useQuery({
    queryKey: ['sales', from, to, marketplace, productId],
    queryFn: () => {
      const searchParams = new URLSearchParams({ from, to })
      if (marketplace) searchParams.set('marketplace', marketplace)
      if (productId) searchParams.set('productId', productId)
      return apiFetch<{ items: SaleItem[] }>(`/api/sales?${searchParams}`)
    },
  })

  const handleDelete = async () => {
    if (deleteId === null) return
    try {
      await apiFetch(`/api/sales/${deleteId}`, { method: 'DELETE' })
      setDeleteId(null)
      await ui.refresh()
      ui.notify('Продажа удалена, показатели пересчитаны')
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Не удалось удалить продажу')
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl">Продажи</h1>
      <search>
        <form className="flex flex-wrap gap-3" onSubmit={(event) => event.preventDefault()}>
          <label className="grid gap-1 text-sm">
            Площадка
            <select
              className="rounded-md border border-line bg-white px-3 py-2"
              value={marketplace}
              onChange={(event) => setMarketplace(event.target.value)}
            >
              <option value="">Все</option>
              <option value="ozon">Ozon</option>
              <option value="wb">Wildberries</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Товар
            <select
              className="rounded-md border border-line bg-white px-3 py-2"
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
            >
              <option value="">Все</option>
              {catalog.data?.products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </label>
        </form>
      </search>
      <QueryNotice
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={query.data?.items.length === 0}
        empty="В выбранном периоде нет продаж."
      >
        <div className="min-w-0 rounded-xl border border-line bg-card">
          <p className="px-3 py-2 text-sm text-stone-600">
            Фильтр отбирает сделки по дате продажи. Суммы в строке учитывают расходы и возвраты за
            всё время сделки. В обзоре суммы относятся к датам операций.
          </p>
          <ScrollableTable label="Список продаж">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-stone-500">
                  <th scope="col" className="px-3 py-2">
                    Дата
                  </th>
                  <th scope="col">Площадка</th>
                  <th scope="col">Товар</th>
                  <th scope="col">Кол-во</th>
                  <th scope="col">Цена</th>
                  <th scope="col">Выручка</th>
                  <th scope="col">Себестоимость</th>
                  <th scope="col">Расходы</th>
                  <th scope="col">Прибыль</th>
                  <th scope="col">Маржа</th>
                  <th scope="col">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data?.items.map((sale) => (
                  <tr key={sale.id} className="border-b border-line/70">
                    <td className="px-3 py-2">{formatDate(sale.date)}</td>
                    <td>{sale.marketplace.name}</td>
                    <td>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => setOpenId(sale.id)}
                      >
                        {sale.product?.name ?? `Не сопоставлен (${sale.unmappedArticle ?? '—'})`}
                      </button>
                      {sale.status === 'cancelled' ? (
                        <span className="ml-2 text-xs text-stone-500">Отменена</span>
                      ) : null}
                      {sale.hasShortage ? (
                        <span className="ml-2 text-xs text-rust">Оценочная с/с</span>
                      ) : null}
                    </td>
                    <td className="num">{sale.quantity}</td>
                    <td className="num">{formatMoney(sale.unitPrice)}</td>
                    <td className="num">{formatMoney(sale.revenue)}</td>
                    <td className="num">{formatMoney(sale.cogs)}</td>
                    <td className="num">{formatMoney(sale.expenses)}</td>
                    <td className={`num ${sale.profit < 0 ? 'text-rust' : ''}`}>
                      {formatMoney(sale.profit)}
                    </td>
                    <td>
                      {sale.marginPct === null
                        ? '—'
                        : `${sale.marginPct.toLocaleString('ru-RU')} %`}
                    </td>
                    <td>
                      {sale.origin === 'api' ? (
                        <span className="text-xs text-stone-500">Из API</span>
                      ) : (
                        <button
                          type="button"
                          className="text-rust"
                          aria-label={`Удалить продажу от ${formatDate(sale.date)}`}
                          onClick={() => setDeleteId(sale.id)}
                        >
                          Удалить
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollableTable>
        </div>
      </QueryNotice>
      <SaleDetailsDialog
        saleId={openId}
        onClose={() => {
          setOpenId(null)
          if (params.get('sale')) setParams(search)
        }}
      />
      <Modal open={deleteId !== null} title="Удалить продажу?" onClose={() => setDeleteId(null)}>
        <p className="mb-4">Расходы этой продажи тоже удалятся, показатели пересчитаются.</p>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-md bg-rust px-4 py-2 text-white"
            onClick={() => void handleDelete()}
          >
            Удалить
          </button>
          <button
            type="button"
            className="rounded-md border border-line px-4 py-2"
            onClick={() => setDeleteId(null)}
          >
            Отмена
          </button>
        </div>
      </Modal>
    </div>
  )
}
