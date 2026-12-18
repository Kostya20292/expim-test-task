# Задание №2. Прототип управленческой аналитики — дизайн

Требования: [`requirements.md`](./requirements.md). План работ: [`tasks.md`](./tasks.md).

## 1. Обзор

Прототип — упрощённая реализация архитектуры из задания №1:

- один процесс Express — модульный монолит, БД SQLite;
- пересчёт FIFO и проводок выполняется синхронно в транзакции операции, а не через очередь;
- React SPA, которая общается с сервером только через REST API.

```text
Браузер (React SPA, Vite :5173)
   │  /api/*  (прокси Vite в dev-режиме)
   ▼
Express :3001
   ├─ routes      HTTP, валидация Zod, коды ответов
   ├─ services    сценарии: «добавить продажу», «синхронизировать Ozon», отчёты
   ├─ domain      чистые функции: FIFO, построение проводок, деньги
   └─ db          Drizzle + better-sqlite3 (синхронный API), миграции, seed
   ▼
server/data/expim.db (SQLite, файл не в git)
```

## 2. Технологии

Версии — актуальные на 18.12.2026 (`npm view`), фиксируются в `package.json` при установке.

| Пакет                                 | Версия      | Где            | Назначение                                                                                                                                         |
| ------------------------------------- | ----------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm workspaces                       | 12.x        | корень         | Монорепозиторий `client`, `server`, `shared`                                                                                                       |
| TypeScript                            | 7.x         | все            | Строгий режим. Если TS 7 окажется несовместим с инструментами — фиксируем 6.x                                                                      |
| express                               | 5.x         | server         | HTTP. Express 5 сам передаёт ошибки async-обработчиков в error middleware                                                                          |
| drizzle-orm / drizzle-kit             | 0.45 / 0.31 | server         | Схема, миграции, запросы                                                                                                                           |
| better-sqlite3                        | 13.x        | server         | Драйвер SQLite, синхронные транзакции                                                                                                              |
| zod                                   | 4.x         | shared         | Схемы входных данных — общие для клиента и сервера                                                                                                 |
| tsx                                   | 4.x         | server         | Запуск TypeScript в dev-режиме (`tsx watch`)                                                                                                       |
| vitest                                | 5.x         | server, shared | Тесты                                                                                                                                              |
| react / react-dom                     | 19.x        | client         | UI                                                                                                                                                 |
| vite + @vitejs/plugin-react           | 8.x         | client         | Сборка, dev-сервер, прокси `/api`                                                                                                                  |
| tailwindcss + @tailwindcss/vite       | 4.x         | client         | Стили                                                                                                                                              |
| shadcn (CLI) + Radix                  | 4.x         | client         | Компоненты: button, card, table, dialog, alert-dialog, sheet, select, input, label, popover, calendar, badge, tooltip, sonner, skeleton, separator |
| react-router                          | 8.x         | client         | Маршруты. API уточняем по документации при реализации                                                                                              |
| @tanstack/react-query                 | 5.x         | client         | Запросы, кэш, инвалидация после изменений                                                                                                          |
| react-hook-form + @hookform/resolvers | актуальные  | client         | Формы с Zod-валидацией                                                                                                                             |
| recharts                              | 3.x         | client         | График выручки и прибыли по дням                                                                                                                   |
| date-fns                              | 4.x         | client, shared | Пресеты периода, форматирование дат                                                                                                                |
| lucide-react                          | актуальная  | client         | Иконки                                                                                                                                             |
| concurrently                          | 10.x        | корень         | `pnpm dev` запускает client и server вместе                                                                                                        |
| prettier                              | актуальная  | корень         | Форматирование                                                                                                                                     |

## 3. Структура репозитория

```text
expim-test-task/
├── package.json               скрипты: dev, test, typecheck, db:reset, format
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── README.md
├── docs/                      задание №1 (и позже №3)
├── specs/                     эта спецификация
├── shared/                    @expim/shared — без сборки, экспорт из src/index.ts
│   └── src/
│       ├── money.ts           toKopecks, formatMoney, calcMarginPct
│       ├── dates.ts           ISO-даты, formatDate
│       ├── schemas.ts         Zod-схемы входных данных API
│       ├── dto.ts             типы ответов API
│       └── index.ts
├── server/                    @expim/server
│   ├── drizzle/               SQL-миграции (генерируются drizzle-kit, коммитятся)
│   ├── data/                  expim.db (в .gitignore)
│   └── src/
│       ├── index.ts           запуск: миграции → seed при пустой БД → listen
│       ├── app.ts             createApp(db) — для запуска и тестов
│       ├── db/                client.ts, schema.ts, seed.ts
│       ├── shared/            errors.ts, validate.ts, ids.ts
│       └── modules/
│           ├── catalog/       товары, площадки, кабинеты, справочники
│           ├── purchasing/    поступления
│           ├── sales/         продажи, расходы, возвраты
│           ├── inventory/     domain/fifo.ts, остатки
│           ├── finance/       domain/ledger.ts, recalc.service.ts
│           ├── analytics/     sql/pnl.sql, отчёты, детализация
│           ├── integrations/  adapters/{ozon,wb}.ts, fixtures/, sync.service.ts
│           └── admin/         сброс к тестовым данным
└── client/                    @expim/client
    └── src/
        ├── main.tsx, app/     роутер, провайдеры, layout
        ├── components/ui/     компоненты shadcn
        ├── shared/            api-клиент, query keys, usePeriod, форматтеры
        ├── features/          period-filter, breakdown, purchase-form, sale-form, …
        └── pages/             dashboard, sales, purchases, inventory, integrations
```

Модуль сервера состоит из `routes.ts` (HTTP), `service.ts` (сценарии, транзакции) и при необходимости `domain/` (чистые функции). Модуль не обращается к таблицам другого модуля напрямую, а вызывает его сервис. Исключение — `analytics`: этот модуль только читает данные и строит отчёты SQL-запросами по всем таблицам.

## 4. Модель данных прототипа

Логическая модель та же, что в [`docs/schema.sql`](../docs/schema.sql). Отличия прототипа:

| Отличие                                                                                        | Причина                                                             |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Даты — `text` в формате `YYYY-MM-DD` вместо `timestamptz`                                      | Тестовые данные только с датами; нет проблем с часовыми поясами     |
| Нет `suppliers`, `accounting_periods`, `recalc_queue`, `outbox_events`, `sync_reconciliations` | Вне границ прототипа (requirements §3)                              |
| Пересчёт синхронный в транзакции операции                                                      | SQLite, один процесс, мгновенный объём                              |
| `purchase_receipts.origin`, `sync_runs.scenario` — дополнительные поля                         | Различать эталон / ручной ввод / API; показывать сценарий в журнале |
| `CHECK` с `num_nonnulls` заменён на сумму условий                                              | В SQLite нет `num_nonnulls`                                         |

Таблицы прототипа (Drizzle, `server/src/db/schema.ts`):

```text
marketplaces            id, code (ozon|wb), name
marketplace_accounts    id, marketplace_id, name
products                id, sku UNIQUE, name, created_at
marketplace_listings    id, account_id, product_id NULL, external_product_id, seller_article
                        UNIQUE(account_id, external_product_id)
purchase_receipts       id, received_at, origin, created_at
purchase_receipt_items  id, receipt_id → CASCADE, product_id, quantity, unit_cost
inventory_lots          id, product_id, source_type, purchase_item_id → CASCADE, received_at, quantity, unit_cost
sales                   id, account_id, listing_id NULL, product_id NULL, external_id, sold_at,
                        quantity, unit_price, status (active|cancelled), origin, source_hash, sync_run_id
                        UNIQUE(account_id, external_id)
sale_returns            id, account_id, sale_id → CASCADE, product_id, external_id, returned_at,
                        quantity, refund_amount, restock, status, origin, source_hash, sync_run_id
                        UNIQUE(account_id, external_id)
expense_categories      code PK, name
marketplace_fee_mappings marketplace_id, external_type, category_code  PK(marketplace_id, external_type)
expenses                id, account_id, category_code, product_id, sale_id → CASCADE, external_id,
                        occurred_at, amount, status, origin, source_hash, sync_run_id
fifo_allocations        id, product_id, lot_id NULL, sale_id NULL, return_id NULL,
                        quantity, unit_cost, allocated_at, is_estimated
financial_entries       id, occurred_at, entry_type, category_code, amount, product_id,
                        account_id, marketplace_id, sale_id, source_type, source_id
sync_runs               id, account_id, stream, scenario, window_from, window_to, status,
                        started_at, finished_at, rows_fetched, rows_new, rows_changed, rows_unchanged, error
raw_payloads            id, sync_run_id, account_id, stream, external_id, payload, payload_hash, fetched_at
                        UNIQUE(account_id, stream, external_id, payload_hash)
```

`financial_entries.sale_id` — денормализованная ссылка на продажу, к которой относится проводка: выручка и списания продажи, её расходы, её возвраты. С ней P&L по одной продаже и детализация строятся одним запросом без разбора полиморфной ссылки.

Индексы: `inventory_lots(product_id, received_at, id)`, `sales(product_id, sold_at)`, `fifo_allocations(lot_id)`, `fifo_allocations(sale_id)`, `financial_entries(occurred_at)`, `financial_entries(product_id, occurred_at)`, `financial_entries(sale_id)`.

Справочные данные seed:

- площадки `ozon` / `wb` и по одному кабинету на каждую;
- категории расходов `commission`, `logistics`, `advertising`, `storage`, `penalty`, `other`;
- товары `A-001` «Товар А» и `B-001` «Товар Б»;
- карточки площадок для фикстур (раздел 8);
- эталонные операции из requirements §4.

## 5. Деньги и даты

- Все денежные поля в БД и API — целые копейки (`number`, безопасно до 2⁵³).
- Ввод в форме — строка в рублях. Функция `toKopecks('1 234,56') → 123456` принимает пробелы и запятую, отклоняет больше двух знаков после запятой.
- Вывод: `formatMoney(690000) → '6 900 ₽'`, `formatMoney(123456) → '1 234,56 ₽'` (`Intl.NumberFormat('ru-RU')`).
- Маржинальность: `calcMarginPct(profit, revenue)` → `number | null`; при `revenue <= 0` — `null`.
- Даты: строки `YYYY-MM-DD`. Они сравниваются лексикографически, поэтому фильтры в SQL — `BETWEEN :from AND :to`.

## 6. Домен: FIFO и проводки

### 6.1. FIFO — `server/src/modules/inventory/domain/fifo.ts`

Чистая функция без обращений к БД:

```ts
type FifoLot = { id: number; receivedAt: string; quantity: number; unitCost: number }

type FifoSale = { kind: 'sale'; id: number; date: string; quantity: number; order: number }

type FifoReturn = {
  kind: 'return'
  id: number
  saleId: number
  date: string
  quantity: number
  restock: boolean
  order: number
}

type FifoAllocation = {
  lotId: number | null
  saleId: number | null
  returnId: number | null
  quantity: number
  unitCost: number
  date: string
  isEstimated: boolean
}

type FifoResult = {
  allocations: FifoAllocation[]
  lotRemaining: Map<number, number>
}

const computeFifo = (lots: FifoLot[], events: Array<FifoSale | FifoReturn>): FifoResult
```

Алгоритм:

1. Партии сортируются по `(receivedAt, id)`, продажи — по `(date, id)`. Возвраты по более ранним продажам проводятся перед продажами текущего дня. Возврат по продаже того же дня проводится сразу после её списания, не меняя порядок продаж.
2. **Продажа.** Для партий с `receivedAt <= date` и остатком > 0 по порядку списывается `min(need, remaining)`. Если списать всё не удалось, на остаток создаётся списание с `lotId = null`, `isEstimated = true`. Цена такого списания — по правилу R4.4: последняя цена партии с `receivedAt <= date`, иначе ближайшая будущая партия, иначе 0.
3. **Возврат с `restock = true`.** Списания исходной продажи с `lotId !== null` обходятся в обратном порядке. С учётом уже возвращённого по ним создаются списания `−qty` в те же партии по той же цене. Если вернуть нужно больше, чем было списано из партий (часть была недостачей), лишние единицы — это списание `−qty` с `lotId = null` и `isEstimated = true` по оценочной цене продажи. На склад они не возвращаются.
4. **Возврат с `restock = false`** списаний не создаёт.

Сложность — O(события × партии), для прототипа более чем достаточно.

### 6.2. Проводки — `server/src/modules/finance/domain/ledger.ts`

```ts
type LedgerInput = {
  productId: number
  sales: Array<{ id: number; date: string; revenue: number; accountId: number; marketplaceId: number }>
  returns: Array<{ id: number; saleId: number; date: string; refundAmount: number }>
  expenses: Array<{ id: number; saleId: number | null; date: string; amount: number; categoryCode: string; accountId: number | null; marketplaceId: number | null }>
  allocations: Array<FifoAllocation & { id: number }>
}

const buildLedgerEntries = (input: LedgerInput): NewFinancialEntry[]
```

| Источник | entry_type | amount | occurred_at |
| -------------------- | --------------- | ---------------------- | ------------- | ----------- | ------------- |
| активная продажа | `revenue` | `+revenue` | дата продажи |
| активный возврат | `refund` | `−refundAmount` | дата возврата |
| списание под продажу | `cogs` | `−quantity × unitCost` | дата продажи |
| списание по возврату | `cogs_reversal` | `+                     | quantity      | × unitCost` | дата возврата |
| активный расход | `expense` | `−amount` | дата расхода |

Площадка и кабинет у проводок списаний и возвратов берутся от исходной продажи. Расходы отменённых продаж в проводки не попадают.

### 6.3. Пересчёт — `server/src/modules/finance/recalc.service.ts`

```text
recalculateProduct(tx, productId):
  lots      ← inventory_lots товара
  sales     ← активные продажи товара
  returns   ← активные возвраты товара, чья продажа активна
  expenses  ← активные расходы товара, чья продажа активна или не указана
  DELETE fifo_allocations, financial_entries WHERE product_id = productId
  result = computeFifo(lots, sales + returns)
  INSERT allocations → получить id
  INSERT buildLedgerEntries(...)
```

Каждый изменяющий сценарий выполняется в одной транзакции better-sqlite3 (`db.transaction(tx => …)`, синхронный колбэк): изменение операции и `recalculateProduct` для каждого затронутого товара. Если при импорте у операции сменился товар, пересчитываются и старый, и новый.

## 7. REST API

Базовый путь `/api`. Деньги — копейки, даты — `YYYY-MM-DD`, параметры периода — `from`, `to` (включительно). Ошибки:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные данные",
    "details": { "quantity": "Должно быть больше 0" }
  }
}
```

Коды ошибок: `VALIDATION_ERROR` (400), `NOT_FOUND` (404), `CONFLICT` (409, например дубль артикула), `INTERNAL` (500).

### 7.1. Справочники

| Метод и путь         | Ответ / тело                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /api/catalog`   | `{ products: [{id, sku, name}], marketplaces: [{id, code, name}], expenseCategories: [{code, name}] }` |
| `POST /api/products` | тело `{ sku, name }` → `201 { id }`                                                                    |

### 7.2. Поступления

| Метод и путь                 | Ответ / тело                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /api/purchases?from&to` | `{ items: [{ id, date, product, quantity, unitCost, total, soldQuantity, remaining, remainingValue, origin }] }` |
| `POST /api/purchases`        | тело `{ date, productId, quantity, unitCost }` → `201 { id }`                                                    |
| `DELETE /api/purchases/:id`  | `204`                                                                                                            |

`soldQuantity` и `remaining` считаются по всем списаниям, без учёта периода.

### 7.3. Продажи

| Метод и путь                                   | Ответ / тело                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/sales?from&to&marketplace&productId` | `{ items: [{ id, date, marketplace, product, quantity, unitPrice, revenue, cogs, expenses, refunds, profit, marginPct, status, origin, hasShortage }] }`                                                                                                                                                 |
| `GET /api/sales/:id`                           | `{ sale, allocations: [{ lotId, purchaseId, receivedAt, quantity, unitCost, total, isEstimated }], expenses: [{ id, date, categoryCode, categoryName, amount }], returns: [{ id, date, quantity, refundAmount, restock, restoredCost }], pnl: { revenue, refunds, cogs, expenses, profit, marginPct } }` |
| `POST /api/sales`                              | тело `{ date, marketplace: 'ozon' \| 'wb', productId, quantity, unitPrice, expenses: { commission?, logistics?, advertising? } }` → `201 { id }`                                                                                                                                                         |
| `DELETE /api/sales/:id`                        | `204`, вместе с расходами и возвратами продажи                                                                                                                                                                                                                                                           |

P&L продажи (`revenue`, `cogs`, …) берётся из всех `financial_entries` по `sale_id`, а фильтр выбирает сделки по дате продажи. Отчёт за период учитывает проводки по датам их начисления. Например, возврат после конца периода уже виден в карточке продажи, но не попадает в отчёт за день продажи.

### 7.4. Остатки

| Метод и путь                                  | Ответ                                                                                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/inventory?asOf`                     | `{ asOf, totalQuantity, totalValue, products: [{ productId, sku, name, quantity, value, avgUnitCost, lots: [{ lotId, purchaseId, receivedAt, initialQuantity, remaining, unitCost, value }] }] }` |
| `GET /api/inventory/available?productId&date` | `{ available }` — остаток на дату с учётом всех продаж до этой даты включительно                                                                                                                  |

Остаток партии на дату: `quantity − Σ fifo_allocations.quantity WHERE allocated_at <= asOf`.

### 7.5. Отчёты

| Метод и путь                                                               | Ответ                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/reports/period`                                                  | `{ from, to }` — фактические границы операций и остатков для «Весь период»; `null`, если данных нет                                                                                                                    |
| `GET /api/reports/summary?from&to`                                         | `{ revenue, cogs, expenses, profit, marginPct, unitsSold, salesCount, expensesByCategory: [{code, name, amount}], inventory: { asOf, quantity, value }, warnings: { shortageSales, unmappedOperations } }`             |
| `GET /api/reports/pnl?from&to`                                             | `{ rows: PnlRow[], byProduct: PnlRow[], byMarketplace: PnlRow[], total: PnlRow }`. `rows` — результат `pnl.sql` (товар × площадка), остальные разрезы агрегируются из `rows` на сервере, поэтому суммы всегда сходятся |
| `GET /api/reports/expenses?from&to`                                        | `{ rows: [{ categoryCode, categoryName, marketplaceCode, amount }], total }`                                                                                                                                           |
| `GET /api/reports/daily?from&to`                                           | `{ days: [{ date, revenue, profit }], hasGaps }` — до 366 дней включительно дни без операций заполнены нулями; для более широкого периода возвращаются только дни с финансовыми операциями                             |
| `GET /api/reports/breakdown?from&to&metric&productId&marketplace&category` | `{ metric, total, groups: [{ key, label, total, entries: Entry[] }] }`                                                                                                                                                 |

`PnlRow = { productId, productName, marketplaceCode, marketplaceName, revenue, cogs, expenses, profit, marginPct }`. В агрегированных разрезах лишние поля — `null`.

`metric`: `revenue` (проводки `revenue`, `refund`), `cogs` (`cogs`, `cogs_reversal`), `expenses` (`expense`, опционально одна `category`), `profit` (все). `Entry = { id, date, entryType, categoryCode, amount (со знаком), product, marketplace, source: { type, id, label, saleId, lot?: { id, receivedAt, unitCost, purchaseId } } }`.

SQL-запрос отчётности — `server/src/modules/analytics/sql/pnl.sql`. Запрос из [`docs/02-database.md`](../docs/02-database.md#5-отчётные-sql-запросы) с параметрами `:from`, `:to` и группировкой по `product_id, marketplace_id`. Выполняется через `better-sqlite3` `prepare().all({ from, to })`.

### 7.6. Интеграции и администрирование

| Метод и путь                  | Ответ / тело                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `POST /api/integrations/sync` | тело `{ marketplace: 'ozon' \| 'wb', scenario: 'base' \| 'retro' }` → `SyncRun` |
| `GET /api/integrations/runs`  | `{ items: SyncRun[] }`, последние 50                                            |
| `POST /api/admin/reset`       | `204` — очистка операций и журнала синхронизаций, повторный seed                |

`SyncRun = { id, marketplace, scenario, startedAt, finishedAt, status, rowsFetched, rowsNew, rowsChanged, rowsUnchanged, recalculatedProducts, error }`.

## 8. Имитация интеграции

### 8.1. Конвейер — `integrations/sync.service.ts`

```text
sync(marketplace, scenario):
  records = adapter.fetch(scenario)            ← JSON-фикстура
  в транзакции:
    run = INSERT sync_runs(status = running)
    для каждой записи:
      hash = sha256(стабильный JSON записи)
      если версии с таким hash ещё нет в raw_payloads → сохранить её
      ops = adapter.normalize(record)           ← продажа / возврат / расходы
      если текущая операция существует и её source_hash равен hash → unchanged
      upsert ops по (account_id, external_id); товар — через marketplace_listings
      затронутые товары += старый и новый product_id
    recalculateProduct для каждого затронутого товара
    UPDATE sync_runs(status = success, счётчики)
```

`MarketplaceAdapter = { code, fetch(scenario): RawRecord[], normalize(record): NormalizedOps }`. `RawRecord = { stream, externalId, payload }`.

Расходы записи заменяются целиком: удаляются расходы этой продажи с `origin = 'api'`, затем вставляются новые. Отмена — `status = 'cancelled'`, без удаления.

### 8.2. Фикстуры

Структура приближена к ответам площадок, но упрощена. Типы начислений Ozon (`type_id`) условные и переводятся в категории через `marketplace_fee_mappings`: `101 → commission`, `102 → logistics`, `103 → advertising`.

Карточки из seed:

| Товар   | Ozon `sku` / `offer_id`                   | WB `nmId` / `vendorCode` |
| ------- | ----------------------------------------- | ------------------------ |
| Товар А | `1001` / `A-001`                          | `2001` / `A-001`         |
| Товар Б | `1002` / `B-001`                          | `2002` / `B-001`         |
| —       | `1999` / `C-001` — **нет товара** (R13.6) | —                        |

Остаток после эталонных данных: А — 1 шт., Б — 3 шт.

**Ozon, `base`** (`fixtures/ozon/base.json`, по мотивам `/v1/finance/accrual/postings`):

| posting_number | Дата  | Товар    | Кол-во | Цена  | Комиссия / логистика / реклама | Статус    |
| -------------- | ----- | -------- | ------ | ----- | ------------------------------ | --------- |
| `OZ-1001-1`    | 10.12 | А        | 1      | 1 450 | 220 / 90 / 100                 | delivered |
| `OZ-1002-1`    | 12.12 | Б        | 1      | 1 200 | 120 / 60 / 40                  | delivered |
| `OZ-1999-1`    | 13.12 | sku 1999 | 1      | 900   | 100 / 50 / 0                   | delivered |

**Ozon, `retro`** — то же, плюс изменения задним числом:

- новая продажа `OZ-0999-1` от **04.12**: А × 1 по 1 500, комиссия, логистика и реклама 200 / 80 / 0. Она забирает партию 01.12 за 800 ₽. Продажа 05.12 начинает списываться из партии 03.12, и себестоимость Ozon / А пересчитывается;
- `OZ-1001-1` отменена (`cancelled`), поэтому товара А хватает без недостачи;
- у `OZ-1002-1` комиссия исправлена: 120 → 150.

**WB, `base`** (`fixtures/wb/base.json`, по мотивам `/api/finance/v1/sales-reports/detailed`):

| rrdId | srid       | Тип     | Дата  | nmId | Кол-во | Цена  | Комиссия | Логистика |
| ----- | ---------- | ------- | ----- | ---- | ------ | ----- | -------- | --------- |
| 1     | `WB-S-001` | Продажа | 11.12 | 2002 | 1      | 1 250 | 160      | 70        |

**WB, `retro`** — то же, плюс строка 2: `WB-S-001`, «Возврат», 14.12, 1 шт., сумма 1 250, логистика возврата 50, товар вернулся на склад. Возврат возвращает единицу в партию 04.12 и восстанавливает себестоимость.

Повторный запуск любого сценария: `rowsNew = 0`, `rowsChanged = 0`.

## 9. Клиент

### 9.1. Навигация и общий layout

```text
┌───────────────┬──────────────────────────────────────────────────────────────────┐
│ EXPIM         │ Заголовок страницы     [Период: Декабрь 2026 ▾]  [+ Поступление] [+ Продажа] │
│               ├──────────────────────────────────────────────────────────────────┤
│ ▸ Обзор       │                                                                  │
│   Продажи     │                     содержимое страницы                          │
│   Поступления │                                                                  │
│   Остатки     │                                                                  │
│   Интеграции  │                                                                  │
└───────────────┴──────────────────────────────────────────────────────────────────┘
```

Маршруты: `/` (обзор), `/sales`, `/purchases`, `/inventory`, `/integrations`. Период — в query-параметрах (`from` / `to`). Для «Весь период» дополнительно сохраняется `period=all`, чтобы после перезагрузки, навигации и изменения данных брать актуальные границы из API. Ссылки навигации сохраняют текущий период. Кнопки «+ Поступление» и «+ Продажа» доступны с любой страницы и открывают диалоги.

### 9.2. Обзор (дашборд) — ответы на вопросы собственника

```text
[⚠ 1 продажа с оценочной себестоимостью → показать]   [⚠ 1 операция без сопоставленного товара]

┌ Выручка ─────┐ ┌ Прибыль ─────┐ ┌ Маржа ───────┐ ┌ Расходы МП ──┐ ┌ В остатках ──┐
│ 6 900 ₽      │ │ 1 610 ₽      │ │ 23,33 %      │ │ 1 290 ₽      │ │ 2 800 ₽      │
│ 5 шт., 3 прод│ │              │ │              │ │ с/с 4 000 ₽  │ │ 4 шт.        │
└──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘
┌ Выручка и прибыль по дням (Recharts) ─────────────┐ ┌ Площадки ─────────────────┐
│                                                   │ │ Ozon  5 400  1 410  26,1 %│
│                                                   │ │ WB    1 500    200  13,3 %│
└───────────────────────────────────────────────────┘ └───────────────────────────┘
┌ Прибыль по товарам ───────────────────────────────┐ ┌ Где расходы ──────────────┐
│ Товар  Выручка  С/с   Расходы  Прибыль  Маржа     │ │ Категория  Ozon  WB  Итого│
│ Б      2 400   1 200   440     760     31,67 %    │ │ Комиссия   540  150   690 │
│ А      4 500   2 800   850     850     18,89 %    │ │ Реклама    230  100   330 │
│ Итого  6 900   4 000  1 290   1 610    23,33 %    │ │ Логистика  220   50   270 │
└───────────────────────────────────────────────────┘ └───────────────────────────┘
```

| Вопрос собственника               | Блок                                                                        |
| --------------------------------- | --------------------------------------------------------------------------- |
| Сколько заработали                | KPI «Прибыль», «Маржа», график по дням                                      |
| Какие товары приносят прибыль     | «Прибыль по товарам», сортировка по прибыли, отрицательные значения красным |
| Где самые высокие расходы         | «Где расходы» (категория × площадка, сортировка по итогу) и «Площадки»      |
| Сколько денег в остатках          | KPI «В остатках» → страница «Остатки»                                       |
| Из каких операций сложилась цифра | Клик по KPI или денежной ячейке → панель детализации                        |

Нажатие на значение в таблицах — кнопка с `aria-label`, например «Детализация: прибыль, Товар А». Открывает `BreakdownSheet` с тем же разрезом.

### 9.3. Панель детализации (`features/breakdown`)

Боковая панель (shadcn `Sheet`), заголовок — «Прибыль · Товар А · Ozon · 01.12–31.12.2026». Ниже — группы с подытогами:

```text
Выручка                                   +3 000 ₽
  05.12  Продажа #1 · Ozon · 2 × 1 500     +3 000 ₽
Себестоимость                             −1 800 ₽
  05.12  Списание партии от 01.12 · 1 × 800    −800 ₽
  05.12  Списание партии от 03.12 · 1 × 1 000  −1 000 ₽
Комиссия                                    −300 ₽
…
Итого                                        650 ₽
```

Строка продажи ведёт к деталям продажи, строка партии — к поступлению.

### 9.4. Страницы

- **Продажи** — таблица (R3.1), фильтры площадки и товара, метки «Отменена» и «Оценочная с/с». Клик по строке открывает `SaleDetailsSheet` (R3.4). Удаление — через `AlertDialog`.
- **Поступления** — таблица (R2.1), метка «Израсходована», удаление через `AlertDialog`.
- **Остатки** — таблица товаров на дату «по» с раскрывающимися партиями (R5).
- **Интеграции** — две карточки площадок с выбором сценария и кнопкой «Загрузить», журнал запусков, кнопка «Сбросить к тестовым данным» с подтверждением.

### 9.5. Формы

- `react-hook-form` + `zodResolver`. Схемы — из `@expim/shared` (поля денег в форме — строки, преобразуются `toKopecks`).
- В форме продажи — подсказка «Доступно на дату: N шт.» через `GET /api/inventory/available`. Если указано больше доступного, показывается предупреждение (R11.3).
- В форме поступления в выборе товара есть пункт «+ Новый товар»: он открывает поля артикула и названия, товар создаётся перед поступлением (R10.4).
- После успешной мутации: `queryClient.invalidateQueries()`, toast «Продажа добавлена, показатели пересчитаны», диалог закрывается.

### 9.6. Состояние и данные

- `shared/api/client.ts` — `apiFetch<T>()`: JSON, разбор ошибки в `ApiError`.
- Ключи запросов включают период: `['reports', 'summary', from, to]` и т.п.
- Пока данные загружаются — `Skeleton`, при ошибке — блок с кнопкой «Повторить», при пустых данных — пустое состояние с подсказкой (R8.5).

## 10. Тестирование

| Файл                                               | Тип                                       | Что проверяет                                                                                                                                                                                       | Требования                         |
| -------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `shared/src/money.test.ts`                         | unit                                      | `toKopecks`, `formatMoney`, `calcMarginPct`                                                                                                                                                         | R6.3, R6.4                         |
| `server/src/modules/inventory/domain/fifo.test.ts` | unit                                      | эталонные списания; поступление задним числом; продажа задним числом; недостача и оценочная цена; возврат на склад и без; детерминизм                                                               | R4                                 |
| `server/src/modules/finance/domain/ledger.test.ts` | unit                                      | типы и знаки проводок, отменённые продажи не попадают                                                                                                                                               | R6.2                               |
| `server/src/modules/analytics/reports.test.ts`     | интеграционный (SQLite `:memory:` + seed) | summary = 6 900 / 4 000 / 1 290 / 1 610 / 23,33 %; P&L по трём строкам; остатки 2 800 ₽; добавление и удаление операций пересчитывает показатели                                                    | R1, R5, R6, R7, R10, R11, R12, R15 |
| `server/src/modules/integrations/sync.test.ts`     | интеграционный                            | повторная загрузка без дублей; сценарий `retro`: себестоимость продажи 05.12 становится 2 000 ₽ (было 1 800), отменённая продажа не попадает в отчёты, возврат WB возвращает единицу в партию 04.12 | R13                                |

Тесты сервера создают БД через `createDb(':memory:')` и применяют те же миграции и seed, что и приложение.

## 11. Трассировка требований

| Требование | Где реализуется                                             |
| ---------- | ----------------------------------------------------------- |
| R1         | `db/seed.ts`, `admin/`, §4                                  |
| R2         | `purchasing/`, страница «Поступления»                       |
| R3         | `sales/`, страница «Продажи», `SaleDetailsSheet`            |
| R4         | `inventory/domain/fifo.ts`, `finance/recalc.service.ts`, §6 |
| R5         | `inventory/`, страница «Остатки», KPI «В остатках»          |
| R6, R7     | `analytics/`, `pnl.sql`, дашборд §9.2                       |
| R8         | `usePeriod`, `features/period-filter`                       |
| R9         | `/api/reports/breakdown`, `BreakdownSheet` §9.3             |
| R10, R11   | формы §9.5, `POST /api/purchases`, `POST /api/sales`        |
| R12        | `DELETE`-эндпоинты, `AlertDialog`                           |
| R13        | `integrations/`, §8                                         |
| R14        | `summary.warnings`, алерты дашборда                         |
| R15        | `analytics/sql/pnl.sql`                                     |
| R16        | §10                                                         |
| R17        | корневой `package.json`, `README.md`                        |

## 12. Риски и открытые вопросы

| Риск                                                                   | Что делаем                                                                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| TypeScript 7 (нативный компилятор) несовместим с каким-то инструментом | Откатываемся на TS 6.x, фиксируем в README                                                                       |
| better-sqlite3 не собирается под Node 26 (нативный модуль)             | Проверяем установку первым шагом; запасной вариант — встроенный `node:sqlite` с драйвером Drizzle, если доступен |
| API React Router 8 и shadcn CLI 4 отличаются от привычного             | Сверяемся с документацией (Context7) перед реализацией                                                           |
| Формат фикстур не совпадает с реальными ответами площадок              | Фикстуры явно помечены «по мотивам». Реальный маппинг меняется только внутри адаптера                            |
