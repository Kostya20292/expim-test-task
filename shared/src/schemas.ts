import { z } from 'zod'
import { tryToKopecks } from './money'

const dateSchema = z.iso.date({ error: 'Укажите дату' })

export const periodQuerySchema = z
  .object({
    from: dateSchema,
    to: dateSchema,
  })
  .refine((value) => value.from <= value.to, {
    error: 'Дата начала позже даты окончания',
    path: ['from'],
  })

const optionalQueryNumber = z.preprocess(
  (value) => (value === undefined || value === '' ? undefined : value),
  z.coerce.number().int().positive().optional(),
)

const optionalMarketplace = z.preprocess(
  (value) => (value === undefined || value === '' ? undefined : value),
  z.enum(['ozon', 'wb']).optional(),
)

export const salesQuerySchema = periodQuerySchema.safeExtend({
  marketplace: optionalMarketplace,
  productId: optionalQueryNumber,
})

export const inventoryQuerySchema = z.object({
  asOf: dateSchema,
})

export const availableQuerySchema = z.object({
  productId: z.coerce.number().int().positive(),
  date: dateSchema,
})

export const breakdownQuerySchema = periodQuerySchema.safeExtend({
  metric: z.enum(['revenue', 'cogs', 'expenses', 'profit']),
  productId: z.union([z.literal('none').transform(() => null), optionalQueryNumber]),
  marketplace: z.union([z.literal('none').transform(() => null), optionalMarketplace]),
  category: z.preprocess(
    (value) => (value === undefined || value === '' ? undefined : value),
    z.string().optional(),
  ),
})

export const createProductSchema = z.object({
  sku: z.string().trim().min(1, { error: 'Укажите артикул' }).max(64),
  name: z.string().trim().min(1, { error: 'Укажите название' }).max(200),
})

export const createPurchaseSchema = z
  .object({
    date: dateSchema,
    productId: z.number({ error: 'Выберите товар' }).int().positive().optional(),
    newProduct: createProductSchema.optional(),
    quantity: z.number({ error: 'Укажите количество' }).int().positive({ error: 'Количество должно быть больше 0' }),
    unitCost: z.number({ error: 'Укажите цену' }).int().nonnegative(),
  })
  .refine((value) => (value.productId === undefined) !== (value.newProduct === undefined), {
    error: 'Выберите существующий товар или укажите новый',
    path: ['productId'],
  })

export const mapListingSchema = z.object({
  productId: z.number({ error: 'Выберите товар' }).int().positive(),
})

export const createSaleSchema = z.object({
  date: dateSchema,
  marketplace: z.enum(['ozon', 'wb'], { error: 'Выберите площадку' }),
  productId: z.number({ error: 'Выберите товар' }).int().positive(),
  quantity: z.number({ error: 'Укажите количество' }).int().positive({ error: 'Количество должно быть больше 0' }),
  unitPrice: z.number({ error: 'Укажите цену' }).int().nonnegative(),
  expenses: z
    .object({
      commission: z.number().int().nonnegative().optional(),
      logistics: z.number().int().nonnegative().optional(),
      advertising: z.number().int().nonnegative().optional(),
    })
    .optional(),
})

export const syncRequestSchema = z.object({
  marketplace: z.enum(['ozon', 'wb']),
  scenario: z.enum(['base', 'retro']),
})

const rublesSchema = z
  .string()
  .trim()
  .min(1, { error: 'Укажите сумму' })
  .transform((value, ctx) => {
    const kopecks = tryToKopecks(value)
    if (kopecks === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'Введите сумму в рублях, не больше двух знаков после запятой',
      })
      return z.NEVER
    }
    return kopecks
  })

const optionalRublesSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === '') return undefined
    const kopecks = tryToKopecks(value)
    if (kopecks === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'Введите сумму в рублях, не больше двух знаков после запятой',
      })
      return z.NEVER
    }
    return kopecks
  })

export const purchaseFormSchema = z
  .object({
    date: dateSchema,
    productMode: z.enum(['existing', 'new']),
    productId: z.preprocess(
    (value) => (value === '' || value === undefined || value === null ? undefined : value),
    z.coerce.number().int().positive().optional(),
  ),
    sku: z.string().trim().optional(),
    name: z.string().trim().optional(),
    quantity: z.coerce.number({ error: 'Укажите количество' }).int().positive({
      error: 'Количество должно быть больше 0',
    }),
    unitCost: rublesSchema,
  })
  .superRefine((value, ctx) => {
    if (value.productMode === 'existing' && !value.productId) {
      ctx.addIssue({ code: 'custom', message: 'Выберите товар', path: ['productId'] })
    }
    if (value.productMode === 'new' && !value.sku) {
      ctx.addIssue({ code: 'custom', message: 'Укажите артикул', path: ['sku'] })
    }
    if (value.productMode === 'new' && !value.name) {
      ctx.addIssue({ code: 'custom', message: 'Укажите название', path: ['name'] })
    }
  })

export const saleFormSchema = z.object({
  date: dateSchema,
  marketplace: z.enum(['ozon', 'wb'], { error: 'Выберите площадку' }),
  productId: z.coerce.number({ error: 'Выберите товар' }).int().positive({ error: 'Выберите товар' }),
  quantity: z.coerce
    .number({ error: 'Укажите количество' })
    .int()
    .positive({ error: 'Количество должно быть больше 0' }),
  unitPrice: rublesSchema,
  commission: optionalRublesSchema,
  logistics: optionalRublesSchema,
  advertising: optionalRublesSchema,
})

export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>
export type CreateSaleInput = z.infer<typeof createSaleSchema>
export type CreateProductInput = z.infer<typeof createProductSchema>
export type MapListingInput = z.infer<typeof mapListingSchema>
export type SyncRequest = z.infer<typeof syncRequestSchema>
export type PeriodQuery = z.infer<typeof periodQuerySchema>
export type SalesQuery = z.infer<typeof salesQuerySchema>
export type BreakdownQuery = z.infer<typeof breakdownQuerySchema>
