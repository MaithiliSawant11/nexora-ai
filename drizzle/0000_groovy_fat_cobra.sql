CREATE TABLE `saved_reports` (
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`saved_at` integer NOT NULL,
	`title` text NOT NULL,
	`payload` text NOT NULL,
	PRIMARY KEY(`owner`, `id`)
);
--> statement-breakpoint
CREATE TABLE `draft_usage` (
	`owner` text PRIMARY KEY NOT NULL,
	`window_start` integer NOT NULL,
	`calls` integer NOT NULL
);
