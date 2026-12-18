import { formatDate, formatMoney, type PurchaseItem } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { apiFetch } from '../shared/api'
import { usePeriod } from '../shared/period'
import { Modal, QueryNotice, ScrollableTable, useUi } from '../shared/ui'

export const PurchasesPage = () => {
  const { from, to } = usePeriod()
  const ui = useUi()
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const query = useQuery({
    queryKey: ['purchases', from, to],
    queryFn: () => apiFetch<{ items: PurchaseItem[] }>(`/api/purchases?from=${from}&to=${to}`),
  })

  const handleDelete = async () => {
    if (deleteId === null) return
    try {
      await apiFetch(`/api/purchases/${deleteId}`, { method: 'DELETE' })
      setDeleteId(null)
      await ui.refresh()
      ui.notify('Поступление удалено, показатели пересчитаны')
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Не удалось удалить поступление')
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="text-2xl">Поступления</h1>
      <QueryNotice
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={query.data?.items.length === 0}
        empty="В выбранном периоде нет поступлений."
      >
        <div className="min-w-0 rounded-xl border border-line bg-card">
          <ScrollableTable label="Список поступлений">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-stone-500">
                  <th scope="col" className="px-3 py-2">
                    Дата
                  </th>
                  <th scope="col">Товар</th>
                  <th scope="col">Кол-во</th>
                  <th scope="col">Цена</th>
                  <th scope="col">Сумма</th>
                  <th scope="col">Продано</th>
                  <th scope="col">Остаток</th>
                  <th scope="col">Стоимость остатка</th>
                  <th scope="col">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.data?.items.map((item) => (
                  <tr key={item.id} className="border-b border-line/70">
                    <td className="px-3 py-2">{formatDate(item.date)}</td>
                    <td>
                      {item.product.name}
                      {item.remaining === 0 ? (
                        <span className="ml-2 text-xs text-stone-500">Израсходована</span>
                      ) : null}
                    </td>
                    <td className="num">{item.quantity}</td>
                    <td className="num">{formatMoney(item.unitCost)}</td>
                    <td className="num">{formatMoney(item.total)}</td>
                    <td className="num">{item.soldQuantity}</td>
                    <td className="num">{item.remaining}</td>
                    <td className="num">{formatMoney(item.remainingValue)}</td>
                    <td>
                      <button
                        type="button"
                        className="text-rust"
                        aria-label={`Удалить поступление от ${formatDate(item.date)}`}
                        onClick={() => setDeleteId(item.id)}
                      >
                        Удалить
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollableTable>
        </div>
      </QueryNotice>
      <Modal
        open={deleteId !== null}
        title="Удалить поступление?"
        onClose={() => setDeleteId(null)}
      >
        <p className="mb-4">Себестоимость продаж этого товара будет пересчитана.</p>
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
