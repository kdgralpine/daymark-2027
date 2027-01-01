ALTER TABLE `feeds` ADD `desktop_key` text;--> statement-breakpoint
ALTER TABLE `feeds` ADD `desktop_attempt` integer DEFAULT 0 NOT NULL;