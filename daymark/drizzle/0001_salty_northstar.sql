CREATE TABLE `desktop_link` (
	`slot` text PRIMARY KEY NOT NULL,
	`key_hash` text NOT NULL,
	`owner` text,
	`requested` integer NOT NULL,
	`approved` integer
);
