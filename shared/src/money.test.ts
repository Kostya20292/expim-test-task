import { describe, expect, it } from 'vitest'
import { calcMarginPct, formatMoney, toKopecks, tryToKopecks } from './money'

describe('toKopecks', () => {
  it('переводит рубли с запятой и пробелами', () => {
    expect(toKopecks('1 500')).toBe(150000)
    expect(toKopecks('1 234,56')).toBe(123456)
    expect(toKopecks('0.5')).toBe(50)
    expect(toKopecks('0')).toBe(0)
  })

  it('отклоняет больше двух знаков, отрицательные и пустые значения', () => {
    expect(tryToKopecks('1,234')).toBeNull()
    expect(tryToKopecks('-10')).toBeNull()
    expect(tryToKopecks('')).toBeNull()
    expect(tryToKopecks('abc')).toBeNull()
    expect(() => toKopecks('1,234')).toThrow()
  })
})

describe('formatMoney', () => {
  it('показывает рубли без копеек и с копейками', () => {
    expect(formatMoney(690000)).toBe('6 900 ₽')
    expect(formatMoney(123456)).toBe('1 234,56 ₽')
    expect(formatMoney(-180000)).toBe('-1 800 ₽')
  })
})

describe('calcMarginPct', () => {
  it('округляет до двух знаков и не считает маржу при нулевой выручке', () => {
    expect(calcMarginPct(161000, 690000)).toBe(23.33)
    expect(calcMarginPct(76000, 240000)).toBe(31.67)
    expect(calcMarginPct(20000, 150000)).toBe(13.33)
    expect(calcMarginPct(0, 0)).toBeNull()
    expect(calcMarginPct(-100, 0)).toBeNull()
  })
})
