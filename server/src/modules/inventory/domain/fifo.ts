export type FifoLot = {
  id: number
  receivedAt: string
  quantity: number
  unitCost: number
}

export type FifoSale = {
  kind: 'sale'
  id: number
  date: string
  quantity: number
  order: number
}

export type FifoReturn = {
  kind: 'return'
  id: number
  saleId: number
  date: string
  quantity: number
  restock: boolean
  order: number
}

export type FifoEvent = FifoSale | FifoReturn

export type FifoAllocation = {
  lotId: number | null
  saleId: number | null
  returnId: number | null
  quantity: number
  unitCost: number
  date: string
  isEstimated: boolean
}

export type FifoResult = {
  allocations: FifoAllocation[]
  lotRemaining: Map<number, number>
}

type TakenSlice = { lotId: number | null; qty: number; unitCost: number }

const estimatedUnitCost = (lots: FifoLot[], date: string): number => {
  const sorted = [...lots].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id - b.id)
  const past = sorted.filter((lot) => lot.receivedAt <= date)
  if (past.length > 0) return past[past.length - 1]?.unitCost ?? 0
  return sorted[0]?.unitCost ?? 0
}

const compareEvents = (a: FifoEvent, b: FifoEvent): number => {
  const byDate = a.date.localeCompare(b.date)
  if (byDate !== 0) return byDate
  const kindA = a.kind === 'return' ? 0 : 1
  const kindB = b.kind === 'return' ? 0 : 1
  if (kindA !== kindB) return kindA - kindB
  return a.order - b.order
}

export const computeFifo = (lots: FifoLot[], events: FifoEvent[]): FifoResult => {
  const orderedLots = [...lots].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id - b.id)
  const remaining = new Map<number, number>(orderedLots.map((lot) => [lot.id, lot.quantity]))
  const allocations: FifoAllocation[] = []
  const takenBySale = new Map<number, TakenSlice[]>()
  const salesById = new Map<number, FifoSale>()
  const pendingReturns = new Map<number, FifoReturn[]>()

  for (const event of events) {
    if (event.kind === 'sale') salesById.set(event.id, event)
  }

  const consumeSale = (sale: FifoSale) => {
    let need = sale.quantity
    const taken: TakenSlice[] = []

    for (const lot of orderedLots) {
      if (need === 0) break
      if (lot.receivedAt > sale.date) continue
      const left = remaining.get(lot.id) ?? 0
      if (left <= 0) continue
      const take = Math.min(need, left)
      remaining.set(lot.id, left - take)
      allocations.push({
        lotId: lot.id,
        saleId: sale.id,
        returnId: null,
        quantity: take,
        unitCost: lot.unitCost,
        date: sale.date,
        isEstimated: false,
      })
      taken.push({ lotId: lot.id, qty: take, unitCost: lot.unitCost })
      need -= take
    }

    if (need > 0) {
      const unitCost = estimatedUnitCost(lots, sale.date)
      allocations.push({
        lotId: null,
        saleId: sale.id,
        returnId: null,
        quantity: need,
        unitCost,
        date: sale.date,
        isEstimated: true,
      })
      taken.push({ lotId: null, qty: need, unitCost })
    }

    takenBySale.set(sale.id, taken)
  }

  const restoreReturn = (item: FifoReturn) => {
    const taken = takenBySale.get(item.saleId)
    if (!taken) return
    const saleDate = salesById.get(item.saleId)?.date ?? item.date
    const date = saleDate > item.date ? saleDate : item.date
    let need = item.quantity
    for (let index = taken.length - 1; index >= 0 && need > 0; index -= 1) {
      const slice = taken[index]
      if (!slice || slice.qty <= 0) continue
      const give = Math.min(need, slice.qty)
      slice.qty -= give
      need -= give
      if (slice.lotId !== null) {
        remaining.set(slice.lotId, (remaining.get(slice.lotId) ?? 0) + give)
      }
      allocations.push({
        lotId: slice.lotId,
        saleId: null,
        returnId: item.id,
        quantity: -give,
        unitCost: slice.unitCost,
        date,
        isEstimated: slice.lotId === null,
      })
    }
  }

  for (const event of [...events].sort(compareEvents)) {
    if (event.kind === 'sale') {
      consumeSale(event)
      for (const item of pendingReturns.get(event.id) ?? []) restoreReturn(item)
      pendingReturns.delete(event.id)
      continue
    }

    if (!event.restock) continue
    if (takenBySale.has(event.saleId)) {
      restoreReturn(event)
      continue
    }

    if (salesById.has(event.saleId)) {
      const pending = pendingReturns.get(event.saleId) ?? []
      pending.push(event)
      pendingReturns.set(event.saleId, pending)
    }
  }

  return { allocations, lotRemaining: remaining }
}
