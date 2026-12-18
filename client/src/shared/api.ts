import type { ApiErrorBody } from '@expim/shared'

export class ApiError extends Error {
  readonly status: number
  readonly details?: Record<string, string>

  constructor(message: string, status: number, details?: Record<string, string>) {
    super(message)
    this.status = status
    this.details = details
  }
}

export const apiFetch = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  })
  if (response.status === 204) return undefined as T
  const body = (await response.json()) as T | ApiErrorBody
  if (!response.ok) {
    const error = (body as ApiErrorBody).error
    throw new ApiError(error?.message ?? 'Ошибка запроса', response.status, error?.details)
  }
  return body as T
}
