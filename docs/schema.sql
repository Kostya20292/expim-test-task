-- =====================================================================
-- EXPIM — товарный учёт и управленческая аналитика
-- Целевая СУБД: PostgreSQL 16+. Прототип: SQLite (та же модель через Drizzle ORM).
-- Деньги: bigint в копейках. Количество: integer в штуках. Валюта: RUB.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Каталог: маркетплейсы, кабинеты, товары, карточки на площадках
-- ---------------------------------------------------------------------

CREATE TABLE marketplaces (
    id   smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE,
    name text NOT NULL
);

CREATE TABLE marketplace_accounts (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    marketplace_id     smallint    NOT NULL REFERENCES marketplaces (id),
    name               text        NOT NULL,
    external_client_id text,
    credentials_ref    text,
    is_active          boolean     NOT NULL DEFAULT true,
    created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sku        text        NOT NULL UNIQUE,
    name       text        NOT NULL,
    is_active  boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- product_id = NULL: карточка пришла из API, но ещё не сопоставлена с товаром
CREATE TABLE marketplace_listings (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id          bigint      NOT NULL REFERENCES marketplace_accounts (id),
    product_id          bigint      REFERENCES products (id),
    external_product_id text        NOT NULL,
    seller_article      text,
    barcode             text,
    title               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, external_product_id)
);

CREATE INDEX marketplace_listings_product_idx ON marketplace_listings (product_id);
CREATE INDEX marketplace_listings_article_idx ON marketplace_listings (account_id, seller_article);


-- ---------------------------------------------------------------------
-- 2. Интеграции: запуски синхронизаций, сырые ответы API, сверки
-- ---------------------------------------------------------------------

CREATE TABLE sync_runs (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id     bigint      NOT NULL REFERENCES marketplace_accounts (id),
    stream         text        NOT NULL CHECK (stream IN ('listings', 'sales', 'returns', 'accruals')),
    window_from    timestamptz NOT NULL,
    window_to      timestamptz NOT NULL,
    status         text        NOT NULL CHECK (status IN ('running', 'success', 'partial', 'failed')),
    started_at     timestamptz NOT NULL DEFAULT now(),
    finished_at    timestamptz,
    rows_fetched   integer     NOT NULL DEFAULT 0,
    rows_new       integer     NOT NULL DEFAULT 0,
    rows_changed   integer     NOT NULL DEFAULT 0,
    rows_unchanged integer     NOT NULL DEFAULT 0,
    recalculated_products integer NOT NULL DEFAULT 0,
    error          text
);

CREATE INDEX sync_runs_account_stream_idx ON sync_runs (account_id, stream, started_at DESC);

-- Хранится каждая уникальная версия внешней записи: повтор без изменений не создаёт строку
CREATE TABLE raw_payloads (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sync_run_id   bigint      NOT NULL REFERENCES sync_runs (id),
    account_id    bigint      NOT NULL REFERENCES marketplace_accounts (id),
    stream        text        NOT NULL,
    external_id   text        NOT NULL,
    payload       jsonb       NOT NULL,
    payload_hash  text        NOT NULL,
    fetched_at    timestamptz NOT NULL DEFAULT now(),
    processed_at  timestamptz,
    process_error text,
    UNIQUE (account_id, stream, external_id, payload_hash)
);

CREATE INDEX raw_payloads_unprocessed_idx ON raw_payloads (fetched_at) WHERE processed_at IS NULL;

CREATE TABLE sync_reconciliations (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id         bigint      NOT NULL REFERENCES marketplace_accounts (id),
    period_from        date        NOT NULL,
    period_to          date        NOT NULL,
    metric             text        NOT NULL,
    marketplace_amount bigint      NOT NULL,
    system_amount      bigint      NOT NULL,
    difference         bigint GENERATED ALWAYS AS (marketplace_amount - system_amount) STORED,
    checked_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, period_from, period_to, metric)
);


-- ---------------------------------------------------------------------
-- 3. Закупки: поставщики и поступления
-- ---------------------------------------------------------------------

CREATE TABLE suppliers (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       text        NOT NULL,
    inn        text UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_receipts (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supplier_id bigint      REFERENCES suppliers (id),
    doc_number  text,
    received_at timestamptz NOT NULL,
    status      text        NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted', 'cancelled')),
    origin      text        NOT NULL CHECK (origin IN ('api', 'manual', 'import')),
    comment     text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_receipt_items (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    receipt_id bigint  NOT NULL REFERENCES purchase_receipts (id) ON DELETE CASCADE,
    product_id bigint  NOT NULL REFERENCES products (id),
    quantity   integer NOT NULL CHECK (quantity > 0),
    unit_cost  bigint  NOT NULL CHECK (unit_cost >= 0),
    total_cost bigint GENERATED ALWAYS AS (quantity * unit_cost) STORED
);

CREATE INDEX purchase_receipt_items_product_idx ON purchase_receipt_items (product_id);


-- ---------------------------------------------------------------------
-- 4. Операции маркетплейсов: продажи, возвраты, расходы
-- ---------------------------------------------------------------------

CREATE TABLE sales (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id  bigint      NOT NULL REFERENCES marketplace_accounts (id),
    listing_id  bigint      REFERENCES marketplace_listings (id),
    product_id  bigint      REFERENCES products (id),
    external_id text        NOT NULL,
    sold_at     timestamptz NOT NULL,
    quantity    integer     NOT NULL CHECK (quantity > 0),
    unit_price  bigint      NOT NULL CHECK (unit_price >= 0),
    revenue     bigint GENERATED ALWAYS AS (quantity * unit_price) STORED,
    status      text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    origin      text        NOT NULL CHECK (origin IN ('api', 'manual', 'import')),
    source_hash text,
    sync_run_id bigint      REFERENCES sync_runs (id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, external_id)
);

CREATE INDEX sales_product_date_idx ON sales (product_id, sold_at);
CREATE INDEX sales_date_idx ON sales (sold_at);

CREATE TABLE sale_returns (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id    bigint      NOT NULL REFERENCES marketplace_accounts (id),
    sale_id       bigint      REFERENCES sales (id),
    product_id    bigint      REFERENCES products (id),
    external_id   text        NOT NULL,
    returned_at   timestamptz NOT NULL,
    quantity      integer     NOT NULL CHECK (quantity > 0),
    refund_amount bigint      NOT NULL CHECK (refund_amount >= 0),
    restock       boolean     NOT NULL DEFAULT true,
    status        text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    origin        text        NOT NULL CHECK (origin IN ('api', 'manual', 'import')),
    source_hash   text,
    sync_run_id   bigint      REFERENCES sync_runs (id),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, external_id)
);

CREATE INDEX sale_returns_product_date_idx ON sale_returns (product_id, returned_at);
CREATE INDEX sale_returns_sale_idx ON sale_returns (sale_id);

CREATE TABLE expense_categories (
    code text PRIMARY KEY,
    name text NOT NULL
);

-- Перевод внешних типов начислений (Ozon type_id, WB поля отчёта реализации) во внутренние категории
CREATE TABLE marketplace_fee_mappings (
    marketplace_id smallint NOT NULL REFERENCES marketplaces (id),
    external_type  text     NOT NULL,
    category_code  text     NOT NULL REFERENCES expense_categories (code),
    PRIMARY KEY (marketplace_id, external_type)
);

-- amount > 0 — расход, amount < 0 — компенсация/доплата от площадки
CREATE TABLE expenses (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id    bigint      REFERENCES marketplace_accounts (id),
    category_code text        NOT NULL REFERENCES expense_categories (code),
    product_id    bigint      REFERENCES products (id),
    sale_id       bigint      REFERENCES sales (id),
    external_id   text,
    occurred_at   timestamptz NOT NULL,
    amount        bigint      NOT NULL,
    description   text,
    status        text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
    origin        text        NOT NULL CHECK (origin IN ('api', 'manual', 'import')),
    source_hash   text,
    sync_run_id   bigint      REFERENCES sync_runs (id),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, external_id)
);

CREATE INDEX expenses_product_date_idx ON expenses (product_id, occurred_at);
CREATE INDEX expenses_sale_idx ON expenses (sale_id);
CREATE INDEX expenses_date_idx ON expenses (occurred_at);


-- ---------------------------------------------------------------------
-- 5. Складской учёт: партии и FIFO-списания
-- ---------------------------------------------------------------------

CREATE TABLE inventory_lots (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id       bigint      NOT NULL REFERENCES products (id),
    source_type      text        NOT NULL CHECK (source_type IN ('purchase', 'opening_balance', 'adjustment')),
    purchase_item_id bigint UNIQUE REFERENCES purchase_receipt_items (id) ON DELETE CASCADE,
    received_at      timestamptz NOT NULL,
    quantity         integer     NOT NULL CHECK (quantity > 0),
    unit_cost        bigint      NOT NULL CHECK (unit_cost >= 0),
    CHECK ((source_type = 'purchase') = (purchase_item_id IS NOT NULL))
);

CREATE INDEX inventory_lots_fifo_idx ON inventory_lots (product_id, received_at, id);

-- Проекция, полностью пересчитываемая по товару.
-- quantity > 0 — списание под продажу, quantity < 0 — возврат на склад.
-- lot_id = NULL — оценочное списание или восстановление его себестоимости без движения по партии.
CREATE TABLE fifo_allocations (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id   bigint      NOT NULL REFERENCES products (id),
    lot_id       bigint      REFERENCES inventory_lots (id) ON DELETE CASCADE,
    sale_id      bigint      REFERENCES sales (id) ON DELETE CASCADE,
    return_id    bigint      REFERENCES sale_returns (id) ON DELETE CASCADE,
    quantity     integer     NOT NULL,
    unit_cost    bigint      NOT NULL,
    total_cost   bigint GENERATED ALWAYS AS (quantity * unit_cost) STORED,
    allocated_at timestamptz NOT NULL,
    is_estimated boolean     NOT NULL DEFAULT false,
    CHECK (num_nonnulls(sale_id, return_id) = 1),
    CHECK ((sale_id IS NOT NULL AND quantity > 0) OR (return_id IS NOT NULL AND quantity < 0)),
    CHECK ((lot_id IS NULL) = is_estimated)
);

CREATE INDEX fifo_allocations_lot_idx ON fifo_allocations (lot_id);
CREATE INDEX fifo_allocations_sale_idx ON fifo_allocations (sale_id);
CREATE INDEX fifo_allocations_return_idx ON fifo_allocations (return_id);
CREATE INDEX fifo_allocations_product_date_idx ON fifo_allocations (product_id, allocated_at);


-- ---------------------------------------------------------------------
-- 6. Финансы: журнал проводок, периоды, очередь пересчёта
-- ---------------------------------------------------------------------

-- Знак: доходы > 0, расходы < 0. Прибыль = SUM(amount).
-- sale_id — сделка, к которой относится проводка (продажа, её возврат, списание или расход), для итога по сделке.
-- product_id = NULL — расход кабинета без привязки к товару (например, хранение).
CREATE TABLE financial_entries (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at    timestamptz NOT NULL,
    entry_type     text        NOT NULL CHECK (entry_type IN ('revenue', 'refund', 'cogs', 'cogs_reversal', 'expense', 'adjustment')),
    category_code  text        REFERENCES expense_categories (code),
    amount         bigint      NOT NULL,
    product_id     bigint      REFERENCES products (id),
    account_id     bigint      REFERENCES marketplace_accounts (id),
    marketplace_id smallint    REFERENCES marketplaces (id),
    sale_id        bigint      REFERENCES sales (id) ON DELETE CASCADE,
    source_type    text        NOT NULL CHECK (source_type IN ('sale', 'return', 'expense', 'fifo_allocation', 'manual')),
    source_id      bigint      NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (entry_type <> 'expense' OR category_code IS NOT NULL)
);

CREATE INDEX financial_entries_date_idx ON financial_entries (occurred_at);
CREATE INDEX financial_entries_product_date_idx ON financial_entries (product_id, occurred_at);
CREATE INDEX financial_entries_marketplace_date_idx ON financial_entries (marketplace_id, occurred_at);
CREATE INDEX financial_entries_sale_idx ON financial_entries (sale_id);
CREATE INDEX financial_entries_source_idx ON financial_entries (source_type, source_id);

CREATE TABLE accounting_periods (
    period_start date PRIMARY KEY,
    status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    closed_at    timestamptz,
    closed_by    text
);

CREATE TABLE recalc_queue (
    product_id   bigint PRIMARY KEY REFERENCES products (id),
    recalc_from  timestamptz NOT NULL,
    reason       text        NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now(),
    locked_at    timestamptz
);


-- ---------------------------------------------------------------------
-- 7. Шина событий между модулями (transactional outbox)
-- ---------------------------------------------------------------------

CREATE TABLE outbox_events (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_type     text        NOT NULL,
    aggregate_type text        NOT NULL,
    aggregate_id   text        NOT NULL,
    payload        jsonb       NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    published_at   timestamptz
);

CREATE INDEX outbox_events_unpublished_idx ON outbox_events (created_at) WHERE published_at IS NULL;


-- ---------------------------------------------------------------------
-- 8. Справочные данные
-- ---------------------------------------------------------------------

INSERT INTO marketplaces (code, name) VALUES
    ('ozon', 'Ozon'),
    ('wb', 'Wildberries');

INSERT INTO expense_categories (code, name) VALUES
    ('commission', 'Комиссия маркетплейса'),
    ('logistics', 'Логистика'),
    ('advertising', 'Реклама'),
    ('storage', 'Хранение'),
    ('acquiring', 'Эквайринг'),
    ('penalty', 'Штрафы'),
    ('other', 'Прочие расходы');
