CREATE TABLE `pulse_first` (
	`browser` text PRIMARY KEY NOT NULL,
	`first_seen` text NOT NULL,
	`first_written` text,
	`last_seen` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pulse_expire` ON `pulse_first` (`last_seen`);--> statement-breakpoint
CREATE TABLE `pulse_day` (
	`browser` text NOT NULL,
	`day` text NOT NULL,
	`flags` integer NOT NULL,
	PRIMARY KEY(`browser`, `day`)
);
--> statement-breakpoint
CREATE INDEX `pulse_day_by_date` ON `pulse_day` (`day`);