import type { ZodType } from 'zod'
import { AppError } from './errors'

export const parseInput = <T>(schema: ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const details: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.map(String).join('.') || 'form'
    if (!details[key]) details[key] = issue.message
  }
  throw new AppError(400, 'VALIDATION_ERROR', 'Некорректные данные', details)
}

export const readId = (value: string | string[] | undefined): number => {
  const raw = Array.isArray(value) ? value[0] : value
  const id = Number(raw)
  if (!Number.isInteger(id)) throw new AppError(400, 'VALIDATION_ERROR', 'Некорректный идентификатор')
  return id
}
