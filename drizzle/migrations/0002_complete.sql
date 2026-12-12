CREATE TABLE `loans` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`kind` text NOT NULL,
	`principal` real NOT NULL,
	`currency` text NOT NULL,
	`instalment` real NOT NULL,
	`start_month` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `payroll_adjustments` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`month` text NOT NULL,
	`kind` text NOT NULL,
	`label` text NOT NULL,
	`amount` real NOT NULL,
	`currency` text NOT NULL,
	`taxable` integer DEFAULT true NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `adjustments_month_idx` ON `payroll_adjustments` (`month`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_endpoint_idx` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_emp_idx` ON `push_subscriptions` (`employee_id`);--> statement-breakpoint
CREATE TABLE `salary_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`effective_from` text NOT NULL,
	`annual_pay` real NOT NULL,
	`previous_pay` real,
	`currency` text NOT NULL,
	`reason` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `salary_revisions_emp_idx` ON `salary_revisions` (`employee_id`);--> statement-breakpoint
ALTER TABLE `attendance` ADD `selfie` text;--> statement-breakpoint
ALTER TABLE `attendance` ADD `source` text DEFAULT 'app' NOT NULL;--> statement-breakpoint
ALTER TABLE `offices` ADD `lat` real;--> statement-breakpoint
ALTER TABLE `offices` ADD `lng` real;--> statement-breakpoint
ALTER TABLE `offices` ADD `radius_m` integer;--> statement-breakpoint
ALTER TABLE `offices` ADD `require_selfie` integer DEFAULT false NOT NULL;