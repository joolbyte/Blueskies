CREATE TABLE `buddy` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text,
	`character` text NOT NULL,
	`unresolved` text NOT NULL,
	`avatar` blob,
	FOREIGN KEY (`group_id`) REFERENCES `contact_group`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `connection` (
	`source` text NOT NULL,
	`target` text NOT NULL,
	PRIMARY KEY(`source`, `target`),
	FOREIGN KEY (`source`) REFERENCES `buddy`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target`) REFERENCES `buddy`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "different_buddies" CHECK("connection"."source"<>"connection"."target")
);
--> statement-breakpoint
CREATE TABLE `contact_group` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contact_group_name_unique` ON `contact_group` (`name`);