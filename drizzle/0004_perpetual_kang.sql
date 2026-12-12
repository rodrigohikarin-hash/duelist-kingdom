CREATE TABLE `avalon_identity_transitions` (
	`legacy_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `avalon_identity_transitions_user_id_unique` ON `avalon_identity_transitions` (`user_id`);