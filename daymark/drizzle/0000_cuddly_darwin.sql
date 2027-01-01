CREATE TABLE `feeds` (
	`owner` text NOT NULL,
	`provider` text NOT NULL,
	`sealed` text NOT NULL,
	`last_success` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `owner_provider` ON `feeds` (`owner`,`provider`);--> statement-breakpoint
CREATE TABLE `records` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner` text NOT NULL,
	`key` text NOT NULL,
	`payload` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `owner_key` ON `records` (`owner`,`key`);--> statement-breakpoint
CREATE INDEX `owner_sequence` ON `records` (`owner`,`seq`);