CREATE TABLE `shop_products` (
	`store` text NOT NULL,
	`id` text NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`game` text NOT NULL,
	`category` text NOT NULL,
	`cost` integer NOT NULL,
	`price` integer NOT NULL,
	`stock` integer DEFAULT 0 NOT NULL,
	`minimum` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`store`, `id`),
	CONSTRAINT "shop_stock_nonnegative" CHECK("shop_products"."stock" >= 0 AND "shop_products"."stock" <= 1000000000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shop_sku_idx` ON `shop_products` (`store`,`sku`);--> statement-breakpoint
CREATE TABLE `shop_movements` (
	`store` text NOT NULL,
	`id` text NOT NULL,
	`entity` text NOT NULL,
	`unit` text NOT NULL,
	`delta` integer NOT NULL,
	`reason` text NOT NULL,
	`actor` text NOT NULL,
	`created` text NOT NULL,
	`fingerprint` text NOT NULL,
	`applied` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`store`, `id`)
);
--> statement-breakpoint
CREATE INDEX `shop_movement_history_idx` ON `shop_movements` (`store`,`created`);--> statement-breakpoint
CREATE TABLE `shop_wallets` (
	`store` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`user` text,
	`unit` text NOT NULL,
	`balance` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`store`, `id`),
	CONSTRAINT "shop_balance_nonnegative" CHECK("shop_wallets"."balance" >= 0 AND "shop_wallets"."balance" <= 1000000000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shop_wallet_user_idx` ON `shop_wallets` (`store`,`user`);