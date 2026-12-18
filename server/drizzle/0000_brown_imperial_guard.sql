CREATE TABLE `expense_categories` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer,
	`category_code` text NOT NULL,
	`product_id` integer,
	`sale_id` integer,
	`external_id` text,
	`occurred_at` text NOT NULL,
	`amount` integer NOT NULL,
	`status` text NOT NULL,
	`origin` text NOT NULL,
	`source_hash` text,
	`sync_run_id` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_code`) REFERENCES `expense_categories`(`code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "expenses_status_check" CHECK("expenses"."status" IN ('active', 'cancelled')),
	CONSTRAINT "expenses_amount_check" CHECK("expenses"."amount" >= 0)
);
--> statement-breakpoint
CREATE INDEX `expenses_sale_idx` ON `expenses` (`sale_id`);--> statement-breakpoint
CREATE INDEX `expenses_product_date_idx` ON `expenses` (`product_id`,`occurred_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_account_external` ON `expenses` (`account_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `fifo_allocations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`lot_id` integer,
	`sale_id` integer,
	`return_id` integer,
	`quantity` integer NOT NULL,
	`unit_cost` integer NOT NULL,
	`allocated_at` text NOT NULL,
	`is_estimated` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lot_id`) REFERENCES `inventory_lots`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`return_id`) REFERENCES `sale_returns`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "fifo_one_source" CHECK((("fifo_allocations"."sale_id" IS NOT NULL) + ("fifo_allocations"."return_id" IS NOT NULL)) = 1),
	CONSTRAINT "fifo_qty_sign" CHECK((("fifo_allocations"."sale_id" IS NOT NULL AND "fifo_allocations"."quantity" > 0) OR ("fifo_allocations"."return_id" IS NOT NULL AND "fifo_allocations"."quantity" < 0)))
);
--> statement-breakpoint
CREATE INDEX `fifo_lot_idx` ON `fifo_allocations` (`lot_id`);--> statement-breakpoint
CREATE INDEX `fifo_sale_idx` ON `fifo_allocations` (`sale_id`);--> statement-breakpoint
CREATE INDEX `fifo_product_date_idx` ON `fifo_allocations` (`product_id`,`allocated_at`);--> statement-breakpoint
CREATE TABLE `financial_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`occurred_at` text NOT NULL,
	`entry_type` text NOT NULL,
	`category_code` text,
	`amount` integer NOT NULL,
	`product_id` integer,
	`account_id` integer,
	`marketplace_id` integer,
	`sale_id` integer,
	`source_type` text NOT NULL,
	`source_id` integer NOT NULL,
	FOREIGN KEY (`category_code`) REFERENCES `expense_categories`(`code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`marketplace_id`) REFERENCES `marketplaces`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "entry_type_check" CHECK("financial_entries"."entry_type" IN ('revenue', 'refund', 'cogs', 'cogs_reversal', 'expense', 'adjustment'))
);
--> statement-breakpoint
CREATE INDEX `entries_date_idx` ON `financial_entries` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `entries_product_date_idx` ON `financial_entries` (`product_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `entries_sale_idx` ON `financial_entries` (`sale_id`);--> statement-breakpoint
CREATE TABLE `inventory_lots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`source_type` text NOT NULL,
	`purchase_item_id` integer,
	`received_at` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_cost` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`purchase_item_id`) REFERENCES `purchase_receipt_items`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "lot_source_check" CHECK("inventory_lots"."source_type" IN ('purchase', 'opening_balance', 'adjustment')),
	CONSTRAINT "lot_qty_check" CHECK("inventory_lots"."quantity" > 0),
	CONSTRAINT "lot_cost_check" CHECK("inventory_lots"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE INDEX `lots_fifo_idx` ON `inventory_lots` (`product_id`,`received_at`,`id`);--> statement-breakpoint
CREATE TABLE `marketplace_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`marketplace_id` integer NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`marketplace_id`) REFERENCES `marketplaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `marketplace_fee_mappings` (
	`marketplace_id` integer NOT NULL,
	`external_type` text NOT NULL,
	`category_code` text NOT NULL,
	FOREIGN KEY (`marketplace_id`) REFERENCES `marketplaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_code`) REFERENCES `expense_categories`(`code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fee_mapping_pk` ON `marketplace_fee_mappings` (`marketplace_id`,`external_type`);--> statement-breakpoint
CREATE TABLE `marketplace_listings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`product_id` integer,
	`external_product_id` text NOT NULL,
	`seller_article` text,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `listings_product_idx` ON `marketplace_listings` (`product_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `listings_account_external` ON `marketplace_listings` (`account_id`,`external_product_id`);--> statement-breakpoint
CREATE TABLE `marketplaces` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `marketplaces_code_unique` ON `marketplaces` (`code`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);--> statement-breakpoint
CREATE TABLE `purchase_receipt_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`receipt_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	`unit_cost` integer NOT NULL,
	FOREIGN KEY (`receipt_id`) REFERENCES `purchase_receipts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "purchase_item_qty_check" CHECK("purchase_receipt_items"."quantity" > 0),
	CONSTRAINT "purchase_item_cost_check" CHECK("purchase_receipt_items"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE INDEX `purchase_items_product_idx` ON `purchase_receipt_items` (`product_id`);--> statement-breakpoint
CREATE TABLE `purchase_receipts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`received_at` text NOT NULL,
	`origin` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "purchase_origin_check" CHECK("purchase_receipts"."origin" IN ('import', 'manual', 'api'))
);
--> statement-breakpoint
CREATE TABLE `raw_payloads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sync_run_id` integer NOT NULL,
	`account_id` integer NOT NULL,
	`stream` text NOT NULL,
	`external_id` text NOT NULL,
	`payload` text NOT NULL,
	`payload_hash` text NOT NULL,
	`fetched_at` text NOT NULL,
	FOREIGN KEY (`sync_run_id`) REFERENCES `sync_runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `raw_payload_version` ON `raw_payloads` (`account_id`,`stream`,`external_id`,`payload_hash`);--> statement-breakpoint
CREATE TABLE `sale_returns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`sale_id` integer,
	`product_id` integer,
	`external_id` text NOT NULL,
	`returned_at` text NOT NULL,
	`quantity` integer NOT NULL,
	`refund_amount` integer NOT NULL,
	`restock` integer NOT NULL,
	`status` text NOT NULL,
	`origin` text NOT NULL,
	`source_hash` text,
	`sync_run_id` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "returns_qty_check" CHECK("sale_returns"."quantity" > 0),
	CONSTRAINT "returns_status_check" CHECK("sale_returns"."status" IN ('active', 'cancelled'))
);
--> statement-breakpoint
CREATE INDEX `returns_product_date_idx` ON `sale_returns` (`product_id`,`returned_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `returns_account_external` ON `sale_returns` (`account_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `sales` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`listing_id` integer,
	`product_id` integer,
	`external_id` text NOT NULL,
	`sold_at` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`status` text NOT NULL,
	`origin` text NOT NULL,
	`source_hash` text,
	`sync_run_id` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`listing_id`) REFERENCES `marketplace_listings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sales_qty_check" CHECK("sales"."quantity" > 0),
	CONSTRAINT "sales_price_check" CHECK("sales"."unit_price" >= 0),
	CONSTRAINT "sales_status_check" CHECK("sales"."status" IN ('active', 'cancelled')),
	CONSTRAINT "sales_origin_check" CHECK("sales"."origin" IN ('import', 'manual', 'api'))
);
--> statement-breakpoint
CREATE INDEX `sales_product_date_idx` ON `sales` (`product_id`,`sold_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `sales_account_external` ON `sales` (`account_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `sync_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`stream` text NOT NULL,
	`scenario` text NOT NULL,
	`window_from` text NOT NULL,
	`window_to` text NOT NULL,
	`status` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`rows_fetched` integer NOT NULL,
	`rows_new` integer NOT NULL,
	`rows_changed` integer NOT NULL,
	`rows_unchanged` integer NOT NULL,
	`recalculated_products` integer NOT NULL,
	`error` text,
	FOREIGN KEY (`account_id`) REFERENCES `marketplace_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
