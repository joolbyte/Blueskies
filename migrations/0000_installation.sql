CREATE TABLE `installation` (
	`id` integer PRIMARY KEY NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "singleton" CHECK("installation"."id" = 1)
);

--> statement-breakpoint
INSERT INTO installation (id) VALUES (1);
