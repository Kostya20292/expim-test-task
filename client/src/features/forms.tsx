import { purchaseFormSchema, saleFormSchema, type CatalogResponse } from '@expim/shared'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { useId, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { apiFetch } from '../shared/api'
import { Modal, useUi } from '../shared/ui'

const fieldClass = 'w-full rounded-md border border-line bg-white px-3 py-2'

const today = () => format(new Date(), 'yyyy-MM-dd')

export const OperationDialogs = ({ catalog }: { catalog: CatalogResponse | undefined }) => {
  const ui = useUi()
  return (
    <>
      <PurchaseDialog open={ui.purchaseOpen} catalog={catalog} onClose={ui.closePurchase} />
      <SaleDialog open={ui.saleOpen} catalog={catalog} onClose={ui.closeSale} />
    </>
  )
}

const PurchaseDialog = ({
  open,
  catalog,
  onClose,
}: {
  open: boolean
  catalog: CatalogResponse | undefined
  onClose: () => void
}) => {
  const ui = useUi()
  const [pending, setPending] = useState(false)
  const form = useForm({
    resolver: zodResolver(purchaseFormSchema),
    defaultValues: {
      date: today(),
      productMode: 'existing' as const,
      productId: '',
      sku: '',
      name: '',
      quantity: 1,
      unitCost: '',
    },
  })
  const mode = form.watch('productMode')

  const handleSubmit = form.handleSubmit(async (values) => {
    setPending(true)
    try {
      const product =
        values.productMode === 'new'
          ? { newProduct: { sku: values.sku, name: values.name } }
          : { productId: values.productId }
      await apiFetch('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          date: values.date,
          ...product,
          quantity: values.quantity,
          unitCost: values.unitCost,
        }),
      })
      await ui.refresh()
      ui.notify('Поступление добавлено, показатели пересчитаны')
      form.reset({
        date: today(),
        productMode: 'existing',
        productId: '',
        sku: '',
        name: '',
        quantity: 1,
        unitCost: '',
      })
      onClose()
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Не удалось сохранить')
    } finally {
      setPending(false)
    }
  })

  return (
    <Modal open={open} title="Новое поступление" onClose={onClose}>
      <form className="grid gap-4" onSubmit={handleSubmit} aria-labelledby="purchase-title">
        <Field label="Дата" error={form.formState.errors.date?.message}>
          {(id, describedBy) => (
            <input
              id={id}
              type="date"
              className={fieldClass}
              aria-invalid={Boolean(form.formState.errors.date)}
              aria-describedby={describedBy}
              {...form.register('date')}
            />
          )}
        </Field>
        <fieldset className="grid gap-2">
          <legend className="text-sm">Товар</legend>
          <label className="flex gap-2 text-sm">
            <input type="radio" value="existing" {...form.register('productMode')} /> Существующий
          </label>
          <label className="flex gap-2 text-sm">
            <input type="radio" value="new" {...form.register('productMode')} /> Новый товар
          </label>
        </fieldset>
        {mode === 'existing' ? (
          <Field label="Товар" error={form.formState.errors.productId?.message}>
            {(id, describedBy) => (
              <select
                id={id}
                className={fieldClass}
                aria-invalid={Boolean(form.formState.errors.productId)}
                aria-describedby={describedBy}
                {...form.register('productId')}
              >
                <option value="">Выберите</option>
                {catalog?.products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <>
            <Field label="Артикул" error={form.formState.errors.sku?.message}>
              {(id, describedBy) => (
                <input
                  id={id}
                  className={fieldClass}
                  autoComplete="off"
                  aria-invalid={Boolean(form.formState.errors.sku)}
                  aria-describedby={describedBy}
                  {...form.register('sku')}
                />
              )}
            </Field>
            <Field label="Название" error={form.formState.errors.name?.message}>
              {(id, describedBy) => (
                <input
                  id={id}
                  className={fieldClass}
                  aria-invalid={Boolean(form.formState.errors.name)}
                  aria-describedby={describedBy}
                  {...form.register('name')}
                />
              )}
            </Field>
          </>
        )}
        <Field label="Количество" error={form.formState.errors.quantity?.message}>
          {(id, describedBy) => (
            <input
              id={id}
              className={fieldClass}
              inputMode="numeric"
              aria-invalid={Boolean(form.formState.errors.quantity)}
              aria-describedby={describedBy}
              {...form.register('quantity')}
            />
          )}
        </Field>
        <Field label="Цена закупки за единицу, ₽" error={form.formState.errors.unitCost?.message}>
          {(id, describedBy) => (
            <input
              id={id}
              className={fieldClass}
              inputMode="decimal"
              aria-invalid={Boolean(form.formState.errors.unitCost)}
              aria-describedby={describedBy}
              {...form.register('unitCost')}
            />
          )}
        </Field>
        <button
          type="submit"
          className="rounded-md bg-pine px-4 py-2 text-white disabled:opacity-60"
          disabled={pending}
        >
          {pending ? 'Сохраняем…' : 'Добавить поступление'}
        </button>
      </form>
    </Modal>
  )
}

const SaleDialog = ({
  open,
  catalog,
  onClose,
}: {
  open: boolean
  catalog: CatalogResponse | undefined
  onClose: () => void
}) => {
  const ui = useUi()
  const [pending, setPending] = useState(false)
  const form = useForm({
    resolver: zodResolver(saleFormSchema),
    defaultValues: {
      date: today(),
      marketplace: 'ozon' as const,
      productId: '',
      quantity: 1,
      unitPrice: '',
      commission: '',
      logistics: '',
      advertising: '',
    },
  })
  const date = form.watch('date')
  const productId = form.watch('productId')
  const quantity = Number(form.watch('quantity'))
  const available = useQuery({
    queryKey: ['available', productId, date],
    queryFn: () =>
      apiFetch<{ available: number }>(
        `/api/inventory/available?productId=${productId}&date=${date}`,
      ),
    enabled: open && productId !== '' && date !== '',
  })
  const shortage = available.data !== undefined && quantity > available.data.available

  const handleSubmit = form.handleSubmit(async (values) => {
    setPending(true)
    try {
      await apiFetch('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          date: values.date,
          marketplace: values.marketplace,
          productId: values.productId,
          quantity: values.quantity,
          unitPrice: values.unitPrice,
          expenses: {
            commission: values.commission,
            logistics: values.logistics,
            advertising: values.advertising,
          },
        }),
      })
      await ui.refresh()
      ui.notify('Продажа добавлена, показатели пересчитаны')
      form.reset()
      onClose()
    } catch (error) {
      ui.notify(error instanceof Error ? error.message : 'Не удалось сохранить')
    } finally {
      setPending(false)
    }
  })

  return (
    <Modal open={open} title="Новая продажа" onClose={onClose}>
      <form className="grid gap-4" onSubmit={handleSubmit}>
        <Field label="Дата" error={form.formState.errors.date?.message}>
          {(id, describedBy) => (
            <input
              id={id}
              type="date"
              className={fieldClass}
              aria-describedby={describedBy}
              {...form.register('date')}
            />
          )}
        </Field>
        <Field label="Площадка" error={form.formState.errors.marketplace?.message}>
          {(id, describedBy) => (
            <select
              id={id}
              className={fieldClass}
              aria-describedby={describedBy}
              {...form.register('marketplace')}
            >
              <option value="ozon">Ozon</option>
              <option value="wb">Wildberries</option>
            </select>
          )}
        </Field>
        <Field label="Товар" error={form.formState.errors.productId?.message}>
          {(id, describedBy) => (
            <select
              id={id}
              className={fieldClass}
              aria-invalid={Boolean(form.formState.errors.productId)}
              aria-describedby={describedBy}
              {...form.register('productId')}
            >
              <option value="">Выберите</option>
              {catalog?.products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <p className="text-sm text-stone-600">
          Доступно на дату: {available.data ? `${available.data.available} шт.` : '—'}
        </p>
        {shortage ? (
          <p className="rounded-md bg-rust/10 px-3 py-2 text-sm text-rust" role="status">
            Количества больше, чем есть на складе. Продажа сохранится, недостающая себестоимость
            будет оценочной.
          </p>
        ) : null}
        <Field label="Количество" error={form.formState.errors.quantity?.message}>
          {(id, describedBy) => (
            <input
              id={id}
              className={fieldClass}
              inputMode="numeric"
              aria-describedby={describedBy}
              {...form.register('quantity')}
            />
          )}
        </Field>
        <Field label="Цена за единицу, ₽" error={form.formState.errors.unitPrice?.message}>
          {(id, describedBy) => (
            <input
              id={id}
              className={fieldClass}
              inputMode="decimal"
              aria-describedby={describedBy}
              {...form.register('unitPrice')}
            />
          )}
        </Field>
        <fieldset className="grid gap-3">
          <legend className="text-sm">Расходы на всю продажу, необязательно</legend>
          <Field label="Комиссия, ₽" error={form.formState.errors.commission?.message}>
            {(id, describedBy) => (
              <input
                id={id}
                className={fieldClass}
                inputMode="decimal"
                aria-describedby={describedBy}
                {...form.register('commission')}
              />
            )}
          </Field>
          <Field label="Логистика, ₽" error={form.formState.errors.logistics?.message}>
            {(id, describedBy) => (
              <input
                id={id}
                className={fieldClass}
                inputMode="decimal"
                aria-describedby={describedBy}
                {...form.register('logistics')}
              />
            )}
          </Field>
          <Field label="Реклама, ₽" error={form.formState.errors.advertising?.message}>
            {(id, describedBy) => (
              <input
                id={id}
                className={fieldClass}
                inputMode="decimal"
                aria-describedby={describedBy}
                {...form.register('advertising')}
              />
            )}
          </Field>
        </fieldset>
        <button
          type="submit"
          className="rounded-md bg-pine px-4 py-2 text-white disabled:opacity-60"
          disabled={pending}
        >
          {pending ? 'Сохраняем…' : 'Добавить продажу'}
        </button>
      </form>
    </Modal>
  )
}

const Field = ({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: (id: string, describedBy?: string) => ReactNode
}) => {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      {children(id, error ? errorId : undefined)}
      {error ? (
        <p id={errorId} className="text-sm text-rust">
          {error}
        </p>
      ) : null}
    </div>
  )
}
