import { describe, expect, it } from 'vitest'
import { computeFifo, type FifoEvent, type FifoLot } from './fifo'

const lot = (id: number, receivedAt: string, quantity: number, unitCost: number): FifoLot => ({
  id,
  receivedAt,
  quantity,
  unitCost,
})

const sale = (id: number, date: string, quantity: number, order = id): FifoEvent => ({
  kind: 'sale',
  id,
  date,
  quantity,
  order,
})

describe('computeFifo', () => {
  it('списывает эталонные данные задания по партиям', () => {
    const productA = computeFifo(
      [lot(1, '2026-12-01', 1, 80000), lot(2, '2026-12-03', 3, 100000)],
      [sale(1, '2026-12-05', 2), sale(2, '2026-12-06', 1)],
    )
    const productB = computeFifo([lot(3, '2026-12-04', 5, 60000)], [sale(3, '2026-12-07', 2)])
    const allocations = [...productA.allocations, ...productB.allocations]
    const lotRemaining = new Map([...productA.lotRemaining, ...productB.lotRemaining])

    expect(allocations.filter((item) => item.saleId === 1)).toEqual([
      expect.objectContaining({ lotId: 1, quantity: 1, unitCost: 80000, isEstimated: false }),
      expect.objectContaining({ lotId: 2, quantity: 1, unitCost: 100000, isEstimated: false }),
    ])
    expect(allocations.filter((item) => item.saleId === 2)).toEqual([
      expect.objectContaining({ lotId: 2, quantity: 1, unitCost: 100000 }),
    ])
    expect(allocations.filter((item) => item.saleId === 3)).toEqual([
      expect.objectContaining({ lotId: 3, quantity: 2, unitCost: 60000 }),
    ])
    expect(lotRemaining.get(2)).toBe(1)
    expect(lotRemaining.get(3)).toBe(3)
  })

  it('пересчитывает более поздние продажи, если поступление добавлено задним числом', () => {
    const before = computeFifo([lot(2, '2026-12-03', 2, 100000)], [sale(1, '2026-12-05', 2)])
    const after = computeFifo(
      [lot(2, '2026-12-03', 2, 100000), lot(1, '2026-12-01', 2, 50000)],
      [sale(1, '2026-12-05', 2)],
    )

    expect(before.allocations.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)).toBe(200000)
    expect(after.allocations.map((item) => item.lotId)).toEqual([1])
    expect(after.allocations.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)).toBe(100000)
  })

  it('отдаёт раннюю партию продаже, вставленной задним числом', () => {
    const { allocations } = computeFifo(
      [lot(1, '2026-12-01', 1, 10000), lot(2, '2026-12-02', 1, 30000)],
      [sale(2, '2026-12-10', 1, 2), sale(1, '2026-12-03', 1, 1)],
    )
    const early = allocations.find((item) => item.saleId === 1)
    const late = allocations.find((item) => item.saleId === 2)
    expect(early).toMatchObject({ lotId: 1, unitCost: 10000 })
    expect(late).toMatchObject({ lotId: 2, unitCost: 30000 })
  })

  it('не списывает партию, поступившую позже даты продажи', () => {
    const { allocations, lotRemaining } = computeFifo([lot(1, '2026-12-10', 5, 10000)], [sale(1, '2026-12-05', 1)])
    expect(allocations).toEqual([
      expect.objectContaining({ lotId: null, quantity: 1, unitCost: 10000, isEstimated: true }),
    ])
    expect(lotRemaining.get(1)).toBe(5)
  })

  it('оценивает недостачу по последней известной цене закупки', () => {
    const { allocations } = computeFifo([lot(1, '2026-12-01', 1, 80000)], [sale(1, '2026-12-05', 3)])
    expect(allocations).toEqual([
      expect.objectContaining({ lotId: 1, quantity: 1, unitCost: 80000, isEstimated: false }),
      expect.objectContaining({ lotId: null, quantity: 2, unitCost: 80000, isEstimated: true }),
    ])
  })

  it('возвращает товар в последние списанные партии по той же цене', () => {
    const { allocations, lotRemaining } = computeFifo(
      [lot(1, '2026-12-01', 1, 80000), lot(2, '2026-12-03', 3, 100000)],
      [
        sale(1, '2026-12-05', 2),
        { kind: 'return', id: 1, saleId: 1, date: '2026-12-08', quantity: 2, restock: true, order: 1 },
      ],
    )
    expect(allocations.filter((item) => item.returnId === 1)).toEqual([
      expect.objectContaining({ lotId: 2, quantity: -1, unitCost: 100000 }),
      expect.objectContaining({ lotId: 1, quantity: -1, unitCost: 80000 }),
    ])
    expect(lotRemaining.get(1)).toBe(1)
    expect(lotRemaining.get(2)).toBe(3)
  })

  it('не возвращает товар на склад, если restock выключен', () => {
    const { allocations, lotRemaining } = computeFifo(
      [lot(1, '2026-12-01', 5, 10000)],
      [
        sale(1, '2026-12-05', 3),
        { kind: 'return', id: 1, saleId: 1, date: '2026-12-06', quantity: 3, restock: false, order: 1 },
      ],
    )
    expect(allocations.every((item) => item.returnId === null)).toBe(true)
    expect(lotRemaining.get(1)).toBe(2)
  })

  it('восстанавливает остаток до следующей продажи того же дня', () => {
    const { allocations, lotRemaining } = computeFifo(
      [lot(1, '2026-12-01', 5, 10000)],
      [
        sale(1, '2026-12-02', 4, 1),
        { kind: 'return', id: 1, saleId: 1, date: '2026-12-02', quantity: 4, restock: true, order: 2 },
        sale(2, '2026-12-02', 3, 3),
      ],
    )
    expect(allocations.find((item) => item.saleId === 2)).toMatchObject({ lotId: 1, quantity: 3, unitCost: 10000 })
    expect(lotRemaining.get(1)).toBe(2)
  })

  it('проводит возврат после исходной продажи, не меняя порядок продаж за день', () => {
    const date = '2026-12-05'
    const { allocations } = computeFifo(
      [lot(1, '2026-12-01', 1, 80000), lot(2, '2026-12-02', 1, 100000)],
      [
        sale(3, date, 1),
        sale(2, date, 1),
        { kind: 'return', id: 1, saleId: 2, date, quantity: 1, restock: true, order: 1 },
        sale(1, date, 1),
      ],
    )

    expect(allocations.map(({ lotId, saleId, returnId, quantity }) => [lotId, saleId, returnId, quantity])).toEqual([
      [1, 1, null, 1],
      [2, 2, null, 1],
      [2, null, 1, -1],
      [2, 3, null, 1],
    ])
  })

  it('не восстанавливает себестоимость больше, чем было продано', () => {
    const { allocations, lotRemaining } = computeFifo(
      [lot(1, '2026-12-01', 5, 10000)],
      [
        sale(1, '2026-12-05', 1),
        { kind: 'return', id: 1, saleId: 1, date: '2026-12-06', quantity: 2, restock: true, order: 1 },
        { kind: 'return', id: 2, saleId: 1, date: '2026-12-07', quantity: 1, restock: true, order: 2 },
      ],
    )
    expect(allocations.filter((item) => item.returnId !== null)).toEqual([
      expect.objectContaining({ lotId: 1, returnId: 1, quantity: -1, unitCost: 10000 }),
    ])
    expect(allocations.reduce((sum, item) => sum + item.quantity, 0)).toBe(0)
    expect(lotRemaining.get(1)).toBe(5)
  })

  it('проводит возврат с датой раньше продажи сразу после неё', () => {
    const { allocations, lotRemaining } = computeFifo(
      [lot(1, '2026-12-01', 5, 10000)],
      [
        sale(1, '2026-12-05', 2),
        { kind: 'return', id: 1, saleId: 1, date: '2026-12-04', quantity: 1, restock: true, order: 1 },
      ],
    )
    expect(allocations.filter((item) => item.returnId === 1)).toEqual([
      expect.objectContaining({ lotId: 1, quantity: -1, unitCost: 10000, date: '2026-12-05' }),
    ])
    expect(lotRemaining.get(1)).toBe(4)
  })

  it('даёт один и тот же результат на одинаковых данных', () => {
    const lots = [lot(2, '2026-12-03', 3, 100000), lot(1, '2026-12-01', 1, 80000)]
    const events = [sale(2, '2026-12-06', 1), sale(1, '2026-12-05', 2)]
    expect(computeFifo(lots, events)).toEqual(computeFifo(lots, events))
  })
})
