import { formatDate, type CatalogResponse, type SyncRun, type UnmappedListing } from '@expim/shared'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { apiFetch } from '../shared/api'
import { Modal, QueryNotice, ScrollableTable, useUi } from '../shared/ui'

export const IntegrationsPage = () => {
  const ui = useUi()
  const [resetOpen, setResetOpen] = useState(false)
  const runs = useQuery({
    queryKey: ['sync-runs'],
    queryFn: () => apiFetch<{ items: SyncRun[] }>('/api/integrations/runs'),
  })

  const handleSync = async (marketplace: 'ozon' | 'wb', scenario: 'base' | 'retro') => {
    try {
      const result = await apiFetch<SyncRun>('/api/integrations/sync', {
        method: 'POST',
        body: JSON.stringify({ marketplace, scenario }),
      })
      await ui.refresh()
      ui.notify(
        `Загружено: новых ${result.rowsNew}, изменено ${result.rowsChanged}, без изменений ${result.rowsUnchanged}`,
      )
    } catch (error) {
      await ui.refresh()
      ui.notify(error instanceof Error ? error.message : 'Не удалось загрузить данные')
    }
  }

  const handleReset = async () => {
    try {
      await apiFetch('/api/admin/reset', { method: 'POST' })
      setResetOpen(false)
      await ui.refresh()
      ui.notify('Данные сброшены к тестовому заданию')
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Не удалось сбросить данные')
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <h1 className="text-2xl">Интеграции</h1>
      <p className="max-w-3xl text-sm text-stone-600">
        Ответы Ozon и Wildberries берутся из JSON-фикстур в формате их API. Повторная загрузка не
        создаёт дублей. Сценарий «С изменениями задним числом» показывает отмену, исправление
        комиссии, позднюю продажу, возврат на склад и хранение без привязки к товару.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <SyncCard title="Ozon" onSync={(scenario) => handleSync('ozon', scenario)} />
        <SyncCard title="Wildberries" onSync={(scenario) => handleSync('wb', scenario)} />
      </div>
      <UnmappedListings />
      <section className="min-w-0">
        <h2 className="mb-2 text-lg">Журнал загрузок</h2>
        <QueryNotice
          isLoading={runs.isLoading}
          error={runs.error}
          onRetry={() => void runs.refetch()}
          isEmpty={runs.data?.items.length === 0}
          empty="Загрузок ещё не было."
        >
          <div className="rounded-xl border border-line bg-card">
            <ScrollableTable label="История синхронизации">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-stone-500">
                    <th scope="col" className="px-3 py-2">
                      Когда
                    </th>
                    <th scope="col">Площадка</th>
                    <th scope="col">Сценарий</th>
                    <th scope="col">Статус</th>
                    <th scope="col">Новые</th>
                    <th scope="col">Изменённые</th>
                    <th scope="col">Без изменений</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.data?.items.map((run) => (
                    <tr key={run.id} className="border-b border-line/70">
                      <td className="px-3 py-2">{formatDate(run.startedAt.slice(0, 10))}</td>
                      <td>{run.marketplace === 'ozon' ? 'Ozon' : 'Wildberries'}</td>
                      <td>{run.scenario === 'retro' ? 'С изменениями' : 'Базовый'}</td>
                      <td>{run.status === 'success' ? 'Успех' : run.status}</td>
                      <td className="num">{run.rowsNew}</td>
                      <td className="num">{run.rowsChanged}</td>
                      <td className="num">{run.rowsUnchanged}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollableTable>
          </div>
        </QueryNotice>
      </section>
      <button
        type="button"
        className="w-fit rounded-md border border-line bg-white px-4 py-2"
        onClick={() => setResetOpen(true)}
      >
        Сбросить к тестовым данным
      </button>
      <Modal open={resetOpen} title="Сбросить данные?" onClose={() => setResetOpen(false)}>
        <p className="mb-4">
          Все добавленные операции и загрузки из API будут удалены. Останутся данные из задания.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-md bg-ink px-4 py-2 text-white"
            onClick={() => void handleReset()}
          >
            Сбросить
          </button>
          <button
            type="button"
            className="rounded-md border border-line px-4 py-2"
            onClick={() => setResetOpen(false)}
          >
            Отмена
          </button>
        </div>
      </Modal>
    </div>
  )
}

const UnmappedListings = () => {
  const listings = useQuery({
    queryKey: ['unmapped-listings'],
    queryFn: () => apiFetch<{ items: UnmappedListing[] }>('/api/listings/unmapped'),
  })
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: () => apiFetch<CatalogResponse>('/api/catalog'),
  })

  if (listings.data?.items.length === 0) return null

  return (
    <section className="min-w-0" aria-labelledby="unmapped-title">
      <h2 id="unmapped-title" className="mb-1 text-lg">
        Требует сопоставления
      </h2>
      <p className="mb-2 max-w-3xl text-sm text-stone-600">
        Карточки площадок без товара компании. Их продажи и расходы не входят в прибыль, пока
        карточка не сопоставлена.
      </p>
      <QueryNotice
        isLoading={listings.isLoading}
        error={listings.error}
        onRetry={() => void listings.refetch()}
      >
        <ul className="grid gap-2">
          {listings.data?.items.map((listing) => (
            <ListingMapper
              key={listing.id}
              listing={listing}
              products={catalog.data?.products ?? []}
            />
          ))}
        </ul>
      </QueryNotice>
    </section>
  )
}

const ListingMapper = ({
  listing,
  products,
}: {
  listing: UnmappedListing
  products: CatalogResponse['products']
}) => {
  const ui = useUi()
  const selectId = useId()
  const [productId, setProductId] = useState('')
  const [pending, setPending] = useState(false)
  const title = `${listing.marketplace.name} · ${listing.sellerArticle ?? '—'} (${listing.externalProductId})`

  const handleMap = async () => {
    if (!productId) return
    setPending(true)
    try {
      await apiFetch(`/api/listings/${listing.id}/map`, {
        method: 'POST',
        body: JSON.stringify({ productId: Number(productId) }),
      })
      await ui.refresh()
      ui.notify('Карточка сопоставлена, показатели пересчитаны')
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Не удалось сопоставить карточку')
    } finally {
      setPending(false)
    }
  }

  return (
    <li className="flex flex-wrap items-end gap-3 rounded-xl border border-amber-300 bg-card p-3">
      <div className="min-w-48 grow">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-stone-600">Активных продаж: {listing.salesCount}</p>
      </div>
      <label htmlFor={selectId} className="sr-only">
        Товар для карточки {title}
      </label>
      <select
        id={selectId}
        className="min-w-48 rounded-md border border-line bg-white px-3 py-2"
        value={productId}
        onChange={(event) => setProductId(event.target.value)}
      >
        <option value="">Выберите товар</option>
        {products.map((product) => (
          <option key={product.id} value={product.id}>
            {product.name} ({product.sku})
          </option>
        ))}
      </select>
      <button
        type="button"
        className="rounded-md bg-pine px-4 py-2 text-white disabled:opacity-60"
        disabled={!productId || pending}
        onClick={() => void handleMap()}
      >
        {pending ? 'Сопоставляем…' : 'Сопоставить'}
      </button>
    </li>
  )
}

const SyncCard = ({
  title,
  onSync,
}: {
  title: string
  onSync: (scenario: 'base' | 'retro') => Promise<void>
}) => {
  const [scenario, setScenario] = useState<'base' | 'retro'>('base')
  const [pending, setPending] = useState(false)
  return (
    <section className="min-w-0 rounded-xl border border-line bg-card p-4">
      <h2 className="text-lg">{title}</h2>
      <label className="mt-3 grid grid-cols-1 gap-1 text-sm">
        Сценарий ответа
        <select
          className="min-w-0 w-full rounded-md border border-line bg-white px-3 py-2"
          value={scenario}
          onChange={(event) => setScenario(event.target.value as 'base' | 'retro')}
        >
          <option value="base">Базовый</option>
          <option value="retro">С изменениями задним числом</option>
        </select>
      </label>
      <button
        type="button"
        className="mt-3 rounded-md bg-pine px-4 py-2 text-white disabled:opacity-60"
        disabled={pending}
        onClick={() => {
          setPending(true)
          void onSync(scenario).finally(() => setPending(false))
        }}
      >
        {pending ? 'Загружаем…' : 'Загрузить'}
      </button>
    </section>
  )
}
