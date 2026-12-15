CREATE TABLE `comp_cycles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`country` text NOT NULL,
	`currency` text NOT NULL,
	`budget_pct` real NOT NULL,
	`effective_from` text NOT NULL,
	`matrix` text NOT NULL,
	`review_cycle` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_by` text NOT NULL,
	`released_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cycle_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`proposed_pct` real,
	`note` text,
	`proposed_by` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `comp_cycles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cycle_entries_unique` ON `cycle_entries` (`cycle_id`,`employee_id`);--> statement-breakpoint
CREATE TABLE `pay_bands` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`level` text NOT NULL,
	`country` text NOT NULL,
	`currency` text NOT NULL,
	`min` real NOT NULL,
	`mid` real NOT NULL,
	`max` real NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pay_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`kind` text DEFAULT 'merit' NOT NULL,
	`current_pay` real NOT NULL,
	`proposed_pay` real NOT NULL,
	`currency` text NOT NULL,
	`pct` real NOT NULL,
	`effective_from` text NOT NULL,
	`new_title` text,
	`new_band_id` text,
	`reason` text NOT NULL,
	`route` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`proposed_by` text NOT NULL,
	`last_approver_id` text,
	`trail` text DEFAULT '[]' NOT NULL,
	`decision_note` text,
	`decided_at` text,
	`cycle_id` text,
	`letter_id` text,
	`applied_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pay_changes_emp_idx` ON `pay_changes` (`employee_id`);--> statement-breakpoint
CREATE INDEX `pay_changes_status_idx` ON `pay_changes` (`status`);--> statement-breakpoint
ALTER TABLE `employees` ADD `band_id` text;