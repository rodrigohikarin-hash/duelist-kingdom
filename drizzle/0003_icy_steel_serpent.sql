CREATE TABLE `avalon_account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` date,
	`refreshTokenExpiresAt` date,
	`scope` text,
	`password` text,
	`createdAt` date NOT NULL,
	`updatedAt` date NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `avalon_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `avalon_account_userId_idx` ON `avalon_account` (`userId`);--> statement-breakpoint
CREATE TABLE `avalon_player_invites` (
	`hash` text PRIMARY KEY NOT NULL,
	`store` text NOT NULL,
	`ranking_id` text NOT NULL,
	`wallet_id` text,
	`created_by` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_by` text,
	`used_at` text,
	FOREIGN KEY (`created_by`) REFERENCES `avalon_user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`used_by`) REFERENCES `avalon_user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `avalon_invite_store` ON `avalon_player_invites` (`store`);--> statement-breakpoint
CREATE TABLE `avalon_player_links` (
	`store` text NOT NULL,
	`ranking_id` text NOT NULL,
	`user_id` text NOT NULL,
	`wallet_id` text,
	`linked_at` text NOT NULL,
	PRIMARY KEY(`store`, `ranking_id`),
	FOREIGN KEY (`user_id`) REFERENCES `avalon_user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `avalon_link_store_user` ON `avalon_player_links` (`store`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `avalon_link_store_wallet` ON `avalon_player_links` (`store`,`wallet_id`);--> statement-breakpoint
CREATE INDEX `avalon_link_user` ON `avalon_player_links` (`user_id`);--> statement-breakpoint
CREATE TABLE `avalon_rate_limit` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer NOT NULL,
	`lastRequest` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `avalon_rate_limit_key_unique` ON `avalon_rate_limit` (`key`);--> statement-breakpoint
CREATE TABLE `avalon_session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` date NOT NULL,
	`token` text NOT NULL,
	`createdAt` date NOT NULL,
	`updatedAt` date NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `avalon_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `avalon_session_token_unique` ON `avalon_session` (`token`);--> statement-breakpoint
CREATE INDEX `avalon_session_userId_idx` ON `avalon_session` (`userId`);--> statement-breakpoint
CREATE TABLE `avalon_user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`image` text,
	`createdAt` date NOT NULL,
	`updatedAt` date NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `avalon_user_email_unique` ON `avalon_user` (`email`);--> statement-breakpoint
CREATE TABLE `avalon_verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` date NOT NULL,
	`createdAt` date NOT NULL,
	`updatedAt` date NOT NULL
);
--> statement-breakpoint
CREATE INDEX `avalon_verification_identifier_idx` ON `avalon_verification` (`identifier`);