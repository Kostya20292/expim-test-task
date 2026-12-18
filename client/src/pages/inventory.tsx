import { formatDate, formatMoney, type InventoryResponse } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../shared/api'
import { usePeriod } from '../shared/period'
import { QueryNotice } from '../shared/ui'

export const InventoryPage = () => {
  const { to } = usePeriod()
  const query = useQuery({
    queryKey: ['inventory', to],
    queryFn: () => apiFetch<InventoryResponse>(`/api/inventory?asOf=${to}`),
  })
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl">Остатки на {formatDate(to)}</h1>
      <QueryNotice
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={query.data?.products.length === 0}
        empty="На эту дату остатков нет."
      >
        {query.data ? (
          <>
            <p className="text-lg">
              Деньги в остатках:{' '}
              <strong className="num">{formatMoney(query.data.totalValue)}</strong> ·{' '}
              {query.data.totalQuantity} шт.
            </p>
            <div className="grid gap-3">
              {query.data.products.map((product) => (
                <details
                  key={product.productId}
                  className="rounded-xl border border-line bg-card px-4 py-3"
                  open
                >
                  <summary className="cursor-pointer">
                    <span className="font-medium">{product.name}</span>
                    <span className="num ml-3">{product.quantity} шт.</span>
                    <span className="num ml-3">{formatMoney(product.value)}</span>
                    <span className="ml-3 text-sm text-stone-500">
                      средняя {formatMoney(product.avgUnitCost)}
                    </span>
                  </summary>
                  <table className="mt-3 w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-stone-500">
                        <th scope="col" className="py-2">
                          Поступление
                        </th>
                        <th scope="col">Было</th>
                        <th scope="col">Остаток</th>
                        <th scope="col">Цена</th>
                        <th scope="col">Стоимость</th>
                      </tr>
                    </thead>
                    <tbody>
                      {product.lots.map((lot) => (
                        <tr key={lot.lotId} className="border-b border-line/70">
                          <td className="py-2">{formatDate(lot.receivedAt)}</td>
                          <td className="num">{lot.initialQuantity}</td>
                          <td className="num">{lot.remaining}</td>
                          <td className="num">{formatMoney(lot.unitCost)}</td>
                          <td className="num">{formatMoney(lot.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              ))}
            </div>
          </>
        ) : null}
      </QueryNotice>
    </div>
  )
}
