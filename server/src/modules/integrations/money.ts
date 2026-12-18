import { tryToKopecks } from '@expim/shared'

export const rublesToKopecks = (value: string | number): number => {
  const text = String(value).trim()
  const kopecks = tryToKopecks(text.replace('-', ''))
  if (kopecks === null) throw new Error(`Некорректная сумма: ${value}`)
  return text.startsWith('-') ? -kopecks : kopecks
}
