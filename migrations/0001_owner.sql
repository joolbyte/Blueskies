CREATE TABLE `access_code` (
	`id` integer PRIMARY KEY NOT NULL,
	`digest` text NOT NULL,
	`expires` integer NOT NULL,
	`purpose` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `owner` (
	`id` integer PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`profile` text NOT NULL,
	`avatar` blob,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "single_owner" CHECK("owner"."id"=1)
);
