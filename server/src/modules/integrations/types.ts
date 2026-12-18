export type RawRecord = {
  stream: string
  externalId: string
  payload: Record<string, unknown>
}

export type NormalizedExpense = {
  externalId: string
  externalType: string
  amount: number
  date: string
}

export type NormalizedSale = {
  externalId: string
  listingExternalId: string
  date: string
  quantity: number
  unitPrice: number
  status: 'active' | 'cancelled'
  expenses: NormalizedExpense[]
}

export type NormalizedReturn = {
  externalId: string
  saleExternalId: string
  listingExternalId: string
  date: string
  quantity: number
  refundAmount: number
  restock: boolean
  expenses: NormalizedExpense[]
}

export type NormalizedAccountExpenses = {
  externalId: string
  date: string
  expenses: NormalizedExpense[]
}

export type NormalizedOperation =
  | { kind: 'sale'; sale: NormalizedSale }
  | { kind: 'return'; saleReturn: NormalizedReturn }
  | { kind: 'account_expenses'; accountExpenses: NormalizedAccountExpenses }

export type MarketplaceAdapter = {
  code: 'ozon' | 'wb'
  fetch: (scenario: 'base' | 'retro') => RawRecord[]
  normalize: (record: RawRecord) => NormalizedOperation
}
