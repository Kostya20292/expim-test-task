import { formatDate, formatMoney, type Metric, type MarketplaceCode } from '@expim/shared'
import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { BreakdownPanel } from '../features/breakdown'

export type BreakdownRequest = {
  metric: Metric
  productId?: number | null
  marketplace?: MarketplaceCode | null
  category?: string
  showMargin?: boolean
  title: string
}

type UiValue = {
  openPurchase: () => void
  openSale: () => void
  purchaseOpen: boolean
  saleOpen: boolean
  closePurchase: () => void
  closeSale: () => void
  openBreakdown: (request: BreakdownRequest) => void
  notify: (message: string) => void
  refresh: () => Promise<void>
}

const UiContext = createContext<UiValue | null>(null)

export const useUi = () => {
  const value = useContext(UiContext)
  if (!value) throw new Error('useUi вне оболочки')
  return value
}

export const UiProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient()
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [saleOpen, setSaleOpen] = useState(false)
  const [breakdown, setBreakdown] = useState<BreakdownRequest | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 3500)
  }
  const refresh = async () => {
    await queryClient.invalidateQueries()
  }

  return (
    <UiContext.Provider
      value={{
        openPurchase: () => setPurchaseOpen(true),
        openSale: () => setSaleOpen(true),
        purchaseOpen,
        saleOpen,
        closePurchase: () => setPurchaseOpen(false),
        closeSale: () => setSaleOpen(false),
        openBreakdown: setBreakdown,
        notify,
        refresh,
      }}
    >
      {children}
      <BreakdownPanel request={breakdown} onClose={() => setBreakdown(null)} />
      <p className="sr-only" aria-live="polite">
        {toast}
      </p>
      {toast ? (
        <p
          className="fixed bottom-4 right-4 z-30 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg"
          role="status"
        >
          {toast}
        </p>
      ) : null}
    </UiContext.Provider>
  )
}

export const Modal = ({
  open,
  title,
  onClose,
  sheet = false,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  sheet?: boolean
  children: ReactNode
}) => {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className={sheet ? 'sheet' : undefined}
      aria-labelledby={titleId}
      closedby="any"
      onClose={onClose}
    >
      <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <h1 id={titleId} className="text-xl">
          {title}
        </h1>
        <form method="dialog">
          <button type="submit" className="rounded-md px-2 py-1 text-sm" aria-label="Закрыть">
            Закрыть
          </button>
        </form>
      </header>
      <div className="overflow-auto px-5 py-4">{children}</div>
    </dialog>
  )
}

export const MoneyButton = ({
  value,
  label,
  prefix = '',
  signed = false,
  onClick,
}: {
  value: number
  label: string
  prefix?: string
  signed?: boolean
  onClick: () => void
}) => {
  const text = `${prefix}${signed && value > 0 ? '+' : ''}${formatMoney(value)}`
  return (
    <button
      type="button"
      className={`num underline-offset-2 hover:underline ${value < 0 ? 'text-rust' : ''}`}
      onClick={onClick}
      aria-label={label}
    >
      {text}
    </button>
  )
}

export const formatPeriod = (from: string, to: string) => `${formatDate(from)} – ${formatDate(to)}`

export const ScrollableTable = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    className="relative min-w-0 max-w-full overflow-x-auto"
    role="region"
    aria-label={label}
    tabIndex={0}
  >
    {children}
  </div>
)

export const QueryNotice = ({
  isLoading,
  error,
  onRetry,
  isEmpty,
  empty,
  children,
}: {
  isLoading: boolean
  error: Error | null
  onRetry: () => void
  isEmpty?: boolean
  empty?: string
  children: ReactNode
}) => {
  if (isLoading) return <p className="text-stone-600">Загрузка…</p>
  if (error) {
    return (
      <p role="alert" className="rounded-lg border border-rust/30 bg-white px-4 py-3">
        {error.message}{' '}
        <button type="button" className="underline" onClick={onRetry}>
          Повторить
        </button>
      </p>
    )
  }
  if (isEmpty)
    return (
      <p className="rounded-lg border border-dashed border-line bg-card px-4 py-8 text-center">
        {empty}
      </p>
    )
  return children
}
