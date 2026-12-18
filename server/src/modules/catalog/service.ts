import { eq } from 'drizzle-orm'
import type { CatalogResponse, MarketplaceCode, ProductRef, UnmappedListing } from '@expim/shared'
import type { CreateProductInput } from '@expim/shared'
import type { AppDb, DbOrTx } from '../../db/client'
import { expenseCategories, marketplaceListings, marketplaces, products } from '../../db/schema'
import { AppError, isUniqueConstraint } from '../../shared/errors'
import { queryAll } from '../../shared/sql'
import { recalculateProduct } from '../finance/recalc.service'
import { assignListingProduct } from '../sales/service'

const asMarketplaceCode = (code: string): MarketplaceCode => {
  if (code !== 'ozon' && code !== 'wb') throw new Error(`Неизвестная площадка ${code}`)
  return code
}

export const getCatalog = (app: AppDb): CatalogResponse => ({
  products: app.db
    .select({ id: products.id, sku: products.sku, name: products.name })
    .from(products)
    .orderBy(products.name)
    .all(),
  marketplaces: app.db
    .select({ code: marketplaces.code, name: marketplaces.name })
    .from(marketplaces)
    .all()
    .map((item) => ({ code: asMarketplaceCode(item.code), name: item.name })),
  expenseCategories: app.db
    .select({ code: expenseCategories.code, name: expenseCategories.name })
    .from(expenseCategories)
    .all(),
})

export const insertProduct = (db: DbOrTx, input: CreateProductInput): ProductRef => {
  try {
    const created = db
      .insert(products)
      .values({ sku: input.sku, name: input.name, createdAt: new Date().toISOString() })
      .returning({ id: products.id, sku: products.sku, name: products.name })
      .get()
    if (!created) throw new AppError(500, 'INTERNAL', 'Не удалось создать товар')
    return created
  } catch (error) {
    if (isUniqueConstraint(error)) throw new AppError(409, 'CONFLICT', 'Артикул уже существует')
    throw error
  }
}

export const createProduct = (app: AppDb, input: CreateProductInput): ProductRef => insertProduct(app.db, input)

export const requireProduct = (db: DbOrTx, productId: number) => {
  const product = db.select().from(products).where(eq(products.id, productId)).get()
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Товар не найден')
  return product
}

export const listUnmappedListings = (app: AppDb): UnmappedListing[] =>
  queryAll<{
    id: number
    marketplace_code: string
    marketplace_name: string
    external_product_id: string
    seller_article: string | null
    sales_count: number
  }>(
    app,
    `SELECT ml.id, m.code AS marketplace_code, m.name AS marketplace_name,
            ml.external_product_id, ml.seller_article,
            (SELECT COUNT(*) FROM sales s WHERE s.listing_id = ml.id AND s.status = 'active') AS sales_count
     FROM marketplace_listings ml
     JOIN marketplace_accounts a ON a.id = ml.account_id
     JOIN marketplaces m ON m.id = a.marketplace_id
     WHERE ml.product_id IS NULL
     ORDER BY sales_count DESC, m.code, ml.external_product_id`,
  ).map((row) => ({
    id: row.id,
    marketplace: { code: asMarketplaceCode(row.marketplace_code), name: row.marketplace_name },
    externalProductId: row.external_product_id,
    sellerArticle: row.seller_article,
    salesCount: row.sales_count,
  }))

export const mapListing = (app: AppDb, listingId: number, productId: number): void => {
  app.db.transaction((tx) => {
    const listing = tx.select().from(marketplaceListings).where(eq(marketplaceListings.id, listingId)).get()
    if (!listing) throw new AppError(404, 'NOT_FOUND', 'Карточка не найдена')
    if (listing.productId !== null) throw new AppError(409, 'CONFLICT', 'Карточка уже сопоставлена с товаром')
    requireProduct(tx, productId)
    tx.update(marketplaceListings).set({ productId }).where(eq(marketplaceListings.id, listingId)).run()
    assignListingProduct(tx, listingId, productId)
    recalculateProduct(tx, productId)
  })
}
