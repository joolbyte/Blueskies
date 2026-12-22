CREATE TABLE `message` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`turn_id` integer NOT NULL,
	`buddy_id` text NOT NULL,
	`role` text NOT NULL,
	`text` text NOT NULL,
	`at` integer NOT NULL,
	`unread` integer NOT NULL,
	FOREIGN KEY (`turn_id`) REFERENCES `reply_turn`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buddy_id`) REFERENCES `buddy`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `history` ON `message` (`buddy_id`,`id`);--> statement-breakpoint
CREATE INDEX `turn_messages` ON `message` (`turn_id`);--> statement-breakpoint
CREATE TABLE `ollama` (
	`id` integer PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`model` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reply_turn` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`buddy_id` text NOT NULL,
	`key` text NOT NULL,
	`state` text NOT NULL,
	`remaining` text NOT NULL,
	`wpm` integer NOT NULL,
	`deadline` integer,
	`error` text,
	FOREIGN KEY (`buddy_id`) REFERENCES `buddy`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reply_turn_key_unique` ON `reply_turn` (`key`);--> statement-breakpoint
CREATE INDEX `turn_queue` ON `reply_turn` (`buddy_id`,`state`,`id`);