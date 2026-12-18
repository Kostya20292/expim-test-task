const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/

export const tryToKopecks = (input: string): number | null => {
  const normalized = input.replace(/\s/g, '').replace(',', '.')
  if (!MONEY_PATTERN.test(normalized)) return null
  const [rubles, fraction = ''] = normalized.split('.')
  return Number(rubles) * 100 + Number(fraction.padEnd(2, '0'))
}

export const toKopecks = (input: string): number => {
  const kopecks = tryToKopecks(input)
  if (kopecks === null) {
    throw new Error('Сумма должна быть неотрицательной, не больше двух знаков после запятой')
  }
  return kopecks
}

export const formatMoney = (kopecks: number): string => {
  const hasFraction = kopecks % 100 !== 0
  const formatted = new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(kopecks / 100)
  return formatted.replaceAll('\u00a0', ' ')
}

export const calcMarginPct = (profit: number, revenue: number): number | null => {
  if (revenue <= 0) return null
  return Math.round((profit / revenue) * 10000) / 100
}
