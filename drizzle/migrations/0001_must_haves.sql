CREATE TABLE `api_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`hash` text NOT NULL,
	`created_by` text NOT NULL,
	`last_used_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `email_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`to` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`error` text,
	`sent_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `email_outbox_created_idx` ON `email_outbox` (`created_at`);--> statement-breakpoint
CREATE TABLE `leave_credits` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`leave_type_id` text NOT NULL,
	`days` real NOT NULL,
	`reason` text NOT NULL,
	`worked_on` text,
	`expires_on` text,
	`status` text DEFAULT 'approved' NOT NULL,
	`approver_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`leave_type_id`) REFERENCES `leave_types`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profile_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`changes` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`approver_id` text,
	`decided_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `profile_changes_status_idx` ON `profile_changes` (`status`);--> statement-breakpoint
CREATE TABLE `webhooks` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`url` text NOT NULL,
	`events` text DEFAULT '[]' NOT NULL,
	`secret` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`last_status` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `employees` ADD `personal_email` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `address` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `emergency_name` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `emergency_phone` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `bank_name` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `bank_account` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `bank_code` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `statutory_ids` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `probation_ends_on` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `email_verified_at` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `email_token` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `email_alerts` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `employees` ADD `totp_secret` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `totp_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `employees` ADD `delegate_id` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `delegate_until` text;--> statement-breakpoint
ALTER TABLE `employees` ADD `calendar_token` text;--> statement-breakpoint
ALTER TABLE `expenses` ADD `step` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `expenses` ADD `first_approver_id` text;--> statement-breakpoint
ALTER TABLE `leave_requests` ADD `step` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_requests` ADD `first_approver_id` text;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `accrual` text DEFAULT 'annual' NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `carry_forward_max` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `encashable` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `during_probation` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `count_non_working` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `notice_days` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `leave_types` ADD `credit_only` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `org_settings` ADD `approval_rules` text DEFAULT '{}' NOT NULL;