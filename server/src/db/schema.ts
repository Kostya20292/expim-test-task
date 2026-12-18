import { sql } from 'drizzle-orm'
import { check, index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core'

const id = (name = 'id') => integer(name, { mode: 'number' }).primaryKey({ autoIncrement: true })

export const marketplaces = sqliteTable('marketplaces', {
  id: id(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
})

export const marketplaceAccounts = sqliteTable('marketplace_accounts', {
  id: id(),
  marketplaceId: integer('marketplace_id', { mode: 'number' })
    .notNull()
    .references(() => marketplaces.id),
  name: text('name').notNull(),
})

export const products = sqliteTable('products', {
  id: id(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull(),
})

export const marketplaceListings = sqliteTable(
  'marketplace_listings',
  {
    id: id(),
    accountId: integer('account_id', { mode: 'number' })
      .notNull()
      .references(() => marketplaceAccounts.id),
    productId: integer('product_id', { mode: 'number' }).references(() => products.id),
    externalProductId: text('external_product_id').notNull(),
    sellerArticle: text('seller_article'),
  },
  (table) => [
    unique('listings_account_external').on(table.accountId, table.externalProductId),
    index('listings_product_idx').on(table.productId),
  ],
)

export const purchaseReceipts = sqliteTable(
  'purchase_receipts',
  {
    id: id(),
    receivedAt: text('received_at').notNull(),
    origin: text('origin').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [check('purchase_origin_check', sql`${table.origin} IN ('import', 'manual', 'api')`)],
)

export const purchaseReceiptItems = sqliteTable(
  'purchase_receipt_items',
  {
    id: id(),
    receiptId: integer('receipt_id', { mode: 'number' })
      .notNull()
      .references(() => purchaseReceipts.id, { onDelete: 'cascade' }),
    productId: integer('product_id', { mode: 'number' })
      .notNull()
      .references(() => products.id),
    quantity: integer('quantity', { mode: 'number' }).notNull(),
    unitCost: integer('unit_cost', { mode: 'number' }).notNull(),
  },
  (table) => [
    check('purchase_item_qty_check', sql`${table.quantity} > 0`),
    check('purchase_item_cost_check', sql`${table.unitCost} >= 0`),
    index('purchase_items_product_idx').on(table.productId),
  ],
)

export const inventoryLots = sqliteTable(
  'inventory_lots',
  {
    id: id(),
    productId: integer('product_id', { mode: 'number' })
      .notNull()
      .references(() => products.id),
    sourceType: text('source_type').notNull(),
    purchaseItemId: integer('purchase_item_id', { mode: 'number' }).references(() => purchaseReceiptItems.id, {
      onDelete: 'cascade',
    }),
    receivedAt: text('received_at').notNull(),
    quantity: integer('quantity', { mode: 'number' }).notNull(),
    unitCost: integer('unit_cost', { mode: 'number' }).notNull(),
  },
  (table) => [
    check('lot_source_check', sql`${table.sourceType} IN ('purchase', 'opening_balance', 'adjustment')`),
    check('lot_qty_check', sql`${table.quantity} > 0`),
    check('lot_cost_check', sql`${table.unitCost} >= 0`),
    index('lots_fifo_idx').on(table.productId, table.receivedAt, table.id),
  ],
)

export const sales = sqliteTable(
  'sales',
  {
    id: id(),
    accountId: integer('account_id', { mode: 'number' })
      .notNull()
      .references(() => marketplaceAccounts.id),
    listingId: integer('listing_id', { mode: 'number' }).references(() => marketplaceListings.id),
    productId: integer('product_id', { mode: 'number' }).references(() => products.id),
    externalId: text('external_id').notNull(),
    soldAt: text('sold_at').notNull(),
    quantity: integer('quantity', { mode: 'number' }).notNull(),
    unitPrice: integer('unit_price', { mode: 'number' }).notNull(),
    status: text('status').notNull(),
    origin: text('origin').notNull(),
    sourceHash: text('source_hash'),
    syncRunId: integer('sync_run_id', { mode: 'number' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    unique('sales_account_external').on(table.accountId, table.externalId),
    check('sales_qty_check', sql`${table.quantity} > 0`),
    check('sales_price_check', sql`${table.unitPrice} >= 0`),
    check('sales_status_check', sql`${table.status} IN ('active', 'cancelled')`),
    check('sales_origin_check', sql`${table.origin} IN ('import', 'manual', 'api')`),
    index('sales_product_date_idx').on(table.productId, table.soldAt),
  ],
)

export const saleReturns = sqliteTable(
  'sale_returns',
  {
    id: id(),
    accountId: integer('account_id', { mode: 'number' })
      .notNull()
      .references(() => marketplaceAccounts.id),
    saleId: integer('sale_id', { mode: 'number' }).references(() => sales.id, { onDelete: 'cascade' }),
    productId: integer('product_id', { mode: 'number' }).references(() => products.id),
    externalId: text('external_id').notNull(),
    returnedAt: text('returned_at').notNull(),
    quantity: integer('quantity', { mode: 'number' }).notNull(),
    refundAmount: integer('refund_amount', { mode: 'number' }).notNull(),
    restock: integer('restock', { mode: 'boolean' }).notNull(),
    status: text('status').notNull(),
    origin: text('origin').notNull(),
    sourceHash: text('source_hash'),
    syncRunId: integer('sync_run_id', { mode: 'number' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    unique('returns_account_external').on(table.accountId, table.externalId),
    check('returns_qty_check', sql`${table.quantity} > 0`),
    check('returns_status_check', sql`${table.status} IN ('active', 'cancelled')`),
    index('returns_product_date_idx').on(table.productId, table.returnedAt),
  ],
)

export const expenseCategories = sqliteTable('expense_categories', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
})

export const marketplaceFeeMappings = sqliteTable(
  'marketplace_fee_mappings',
  {
    marketplaceId: integer('marketplace_id', { mode: 'number' })
      .notNull()
      .references(() => marketplaces.id),
    externalType: text('external_type').notNull(),
    categoryCode: text('category_code')
      .notNull()
      .references(() => expenseCategories.code),
  },
  (table) => [unique('fee_mapping_pk').on(table.marketplaceId, table.externalType)],
)

export const expenses = sqliteTable(
  'expenses',
  {
    id: id(),
    accountId: integer('account_id', { mode: 'number' }).references(() => marketplaceAccounts.id),
    categoryCode: text('category_code')
      .notNull()
      .references(() => expenseCategories.code),
    productId: integer('product_id', { mode: 'number' }).references(() => products.id),
    saleId: integer('sale_id', { mode: 'number' }).references(() => sales.id, { onDelete: 'cascade' }),
    externalId: text('external_id'),
    occurredAt: text('occurred_at').notNull(),
    amount: integer('amount', { mode: 'number' }).notNull(),
    status: text('status').notNull(),
    origin: text('origin').notNull(),
    sourceHash: text('source_hash'),
    syncRunId: integer('sync_run_id', { mode: 'number' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    unique('expenses_account_external').on(table.accountId, table.externalId),
    check('expenses_status_check', sql`${table.status} IN ('active', 'cancelled')`),
    check('expenses_amount_check', sql`${table.amount} >= 0`),
    index('expenses_sale_idx').on(table.saleId),
    index('expenses_product_date_idx').on(table.productId, table.occurredAt),
  ],
)

export const fifoAllocations = sqliteTable(
  'fifo_allocations',
  {
    id: id(),
    productId: integer('product_id', { mode: 'number' })
      .notNull()
      .references(() => products.id),
    lotId: integer('lot_id', { mode: 'number' }).references(() => inventoryLots.id, { onDelete: 'cascade' }),
    saleId: integer('sale_id', { mode: 'number' }).references(() => sales.id, { onDelete: 'cascade' }),
    returnId: integer('return_id', { mode: 'number' }).references(() => saleReturns.id, { onDelete: 'cascade' }),
    quantity: integer('quantity', { mode: 'number' }).notNull(),
    unitCost: integer('unit_cost', { mode: 'number' }).notNull(),
    allocatedAt: text('allocated_at').notNull(),
    isEstimated: integer('is_estimated', { mode: 'boolean' }).notNull(),
  },
  (table) => [
    check(
      'fifo_one_source',
      sql`((${table.saleId} IS NOT NULL) + (${table.returnId} IS NOT NULL)) = 1`,
    ),
    check(
      'fifo_qty_sign',
      sql`((${table.saleId} IS NOT NULL AND ${table.quantity} > 0) OR (${table.returnId} IS NOT NULL AND ${table.quantity} < 0))`,
    ),
    index('fifo_lot_idx').on(table.lotId),
    index('fifo_sale_idx').on(table.saleId),
    index('fifo_product_date_idx').on(table.productId, table.allocatedAt),
  ],
)

export const financialEntries = sqliteTable(
  'financial_entries',
  {
    id: id(),
    occurredAt: text('occurred_at').notNull(),
    entryType: text('entry_type').notNull(),
    categoryCode: text('category_code').references(() => expenseCategories.code),
    amount: integer('amount', { mode: 'number' }).notNull(),
    productId: integer('product_id', { mode: 'number' }).references(() => products.id),
    accountId: integer('account_id', { mode: 'number' }).references(() => marketplaceAccounts.id),
    marketplaceId: integer('marketplace_id', { mode: 'number' }).references(() => marketplaces.id),
    saleId: integer('sale_id', { mode: 'number' }),
    sourceType: text('source_type').notNull(),
    sourceId: integer('source_id', { mode: 'number' }).notNull(),
  },
  (table) => [
    check(
      'entry_type_check',
      sql`${table.entryType} IN ('revenue', 'refund', 'cogs', 'cogs_reversal', 'expense', 'adjustment')`,
    ),
    index('entries_date_idx').on(table.occurredAt),
    index('entries_product_date_idx').on(table.productId, table.occurredAt),
    index('entries_sale_idx').on(table.saleId),
  ],
)

export const syncRuns = sqliteTable('sync_runs', {
  id: id(),
  accountId: integer('account_id', { mode: 'number' })
    .notNull()
    .references(() => marketplaceAccounts.id),
  stream: text('stream').notNull(),
  scenario: text('scenario').notNull(),
  windowFrom: text('window_from').notNull(),
  windowTo: text('window_to').notNull(),
  status: text('status').notNull(),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
  rowsFetched: integer('rows_fetched', { mode: 'number' }).notNull(),
  rowsNew: integer('rows_new', { mode: 'number' }).notNull(),
  rowsChanged: integer('rows_changed', { mode: 'number' }).notNull(),
  rowsUnchanged: integer('rows_unchanged', { mode: 'number' }).notNull(),
  recalculatedProducts: integer('recalculated_products', { mode: 'number' }).notNull(),
  error: text('error'),
})

export const rawPayloads = sqliteTable(
  'raw_payloads',
  {
    id: id(),
    syncRunId: integer('sync_run_id', { mode: 'number' })
      .notNull()
      .references(() => syncRuns.id),
    accountId: integer('account_id', { mode: 'number' })
      .notNull()
      .references(() => marketplaceAccounts.id),
    stream: text('stream').notNull(),
    externalId: text('external_id').notNull(),
    payload: text('payload').notNull(),
    payloadHash: text('payload_hash').notNull(),
    fetchedAt: text('fetched_at').notNull(),
  },
  (table) => [
    unique('raw_payload_version').on(table.accountId, table.stream, table.externalId, table.payloadHash),
  ],
)
