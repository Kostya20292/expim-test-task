export type Origin = 'import' | 'manual' | 'api'
export type MarketplaceCode = 'ozon' | 'wb'
export type Metric = 'revenue' | 'cogs' | 'expenses' | 'profit'

export type ProductRef = { id: number; sku: string; name: string }
export type MarketplaceRef = { code: MarketplaceCode; name: string }

export type CatalogResponse = {
  products: ProductRef[]
  marketplaces: MarketplaceRef[]
  expenseCategories: Array<{ code: string; name: string }>
}

export type PurchaseItem = {
  id: number
  date: string
  product: ProductRef
  quantity: number
  unitCost: number
  total: number
  soldQuantity: number
  remaining: number
  remainingValue: number
  origin: Origin
}

export type SaleItem = {
  id: number
  date: string
  marketplace: MarketplaceRef
  product: ProductRef | null
  unmappedArticle: string | null
  quantity: number
  unitPrice: number
  revenue: number
  cogs: number
  expenses: number
  refunds: number
  profit: number
  marginPct: number | null
  status: 'active' | 'cancelled'
  origin: Origin
  hasShortage: boolean
}

export type PnlSlice = {
  revenue: number
  refunds: number
  cogs: number
  expenses: number
  profit: number
  marginPct: number | null
}

export type SaleDetails = {
  sale: SaleItem
  allocations: Array<{
    lotId: number | null
    purchaseId: number | null
    receivedAt: string | null
    quantity: number
    unitCost: number
    total: number
    isEstimated: boolean
  }>
  expenses: Array<{ id: number; date: string; categoryCode: string; categoryName: string; amount: number }>
  returns: Array<{
    id: number
    date: string
    quantity: number
    refundAmount: number
    restock: boolean
    restoredCost: number
  }>
  pnl: PnlSlice
}

export type InventoryLot = {
  lotId: number
  purchaseId: number | null
  receivedAt: string
  initialQuantity: number
  remaining: number
  unitCost: number
  value: number
}

export type InventoryProduct = {
  productId: number
  sku: string
  name: string
  quantity: number
  value: number
  avgUnitCost: number
  lots: InventoryLot[]
}

export type InventoryResponse = {
  asOf: string
  totalQuantity: number
  totalValue: number
  products: InventoryProduct[]
}

export type SummaryResponse = {
  hasOperations: boolean
  hasFinancialEntries: boolean
  revenue: number
  cogs: number
  expenses: number
  profit: number
  marginPct: number | null
  unitsSold: number
  salesCount: number
  expensesByCategory: Array<{ code: string; name: string; amount: number }>
  inventory: { asOf: string; quantity: number; value: number }
  warnings: { shortageSales: number; unmappedOperations: number }
}

export type PnlRow = {
  productId: number | null
  productName: string | null
  marketplaceCode: MarketplaceCode | null
  marketplaceName: string | null
  revenue: number
  cogs: number
  expenses: number
  profit: number
  marginPct: number | null
}

export type PnlResponse = {
  rows: PnlRow[]
  byProduct: PnlRow[]
  byMarketplace: PnlRow[]
  total: PnlRow
}

export type ExpensesReport = {
  rows: Array<{
    categoryCode: string
    categoryName: string
    marketplaceCode: MarketplaceCode | null
    amount: number
  }>
  total: number
}

export type ReportPeriod = { from: string; to: string }

export type DailyPoint = { date: string; revenue: number; profit: number }

export type DailyReport = { days: DailyPoint[]; hasGaps: boolean }

export type BreakdownEntry = {
  id: number
  date: string
  entryType: 'revenue' | 'refund' | 'cogs' | 'cogs_reversal' | 'expense' | 'adjustment'
  categoryCode: string | null
  amount: number
  product: { id: number; name: string } | null
  marketplace: MarketplaceRef | null
  source: {
    type: string
    id: number
    label: string
    saleId: number | null
    lot: { id: number; receivedAt: string; unitCost: number; purchaseId: number | null } | null
  }
}

export type BreakdownResponse = {
  metric: Metric
  total: number
  groups: Array<{ key: string; label: string; total: number; entries: BreakdownEntry[] }>
}

export type SyncRun = {
  id: number
  marketplace: MarketplaceCode
  scenario: string
  startedAt: string
  finishedAt: string | null
  status: string
  rowsFetched: number
  rowsNew: number
  rowsChanged: number
  rowsUnchanged: number
  recalculatedProducts: number
  error: string | null
}

export type UnmappedListing = {
  id: number
  marketplace: MarketplaceRef
  externalProductId: string
  sellerArticle: string | null
  salesCount: number
}

export type ApiErrorBody = {
  error: {
    code: string
    message: string
    details?: Record<string, string>
  }
}
