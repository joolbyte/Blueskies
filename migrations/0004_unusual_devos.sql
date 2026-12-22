CREATE TABLE `memory_episode` (
	`turn_id` integer PRIMARY KEY NOT NULL,
	`buddy_id` text NOT NULL,
	`summary` text NOT NULL,
	FOREIGN KEY (`turn_id`) REFERENCES `reply_turn`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buddy_id`) REFERENCES `buddy`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `memory_episode_history` ON `memory_episode` (`buddy_id`,`turn_id`);--> statement-breakpoint
CREATE TABLE `character_memory` (
	`buddy_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	FOREIGN KEY (`buddy_id`) REFERENCES `buddy`(`id`) ON UPDATE no action ON DELETE cascade
);
