CREATE TABLE `course_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`assigned_at` text NOT NULL,
	`due_on` text NOT NULL,
	`started_at` text,
	`completed_at` text,
	`reflection` text,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `course_assignments_unique` ON `course_assignments` (`course_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `course_assignments_emp_idx` ON `course_assignments` (`employee_id`);--> statement-breakpoint
CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`url` text,
	`minutes` integer DEFAULT 30 NOT NULL,
	`mandatory` integer DEFAULT false NOT NULL,
	`audience` text DEFAULT '{"all":true}' NOT NULL,
	`due_days` integer DEFAULT 30 NOT NULL,
	`auto_assign` integer DEFAULT true NOT NULL,
	`renew_months` integer DEFAULT 0 NOT NULL,
	`created_by` text NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `letter_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`kind` text NOT NULL,
	`addressed_to` text,
	`purpose` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`document_id` text,
	`decided_by` text,
	`note` text,
	`decided_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `letter_requests_emp_idx` ON `letter_requests` (`employee_id`);--> statement-breakpoint
CREATE INDEX `letter_requests_status_idx` ON `letter_requests` (`status`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`client` text,
	`billable` integer DEFAULT true NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`owner_id` text,
	`hue` integer DEFAULT 210 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `time_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`timesheet_id` text NOT NULL,
	`project_id` text NOT NULL,
	`date` text NOT NULL,
	`minutes` integer NOT NULL,
	`note` text,
	FOREIGN KEY (`timesheet_id`) REFERENCES `timesheets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `time_entries_cell` ON `time_entries` (`timesheet_id`,`project_id`,`date`);--> statement-breakpoint
CREATE INDEX `time_entries_project_idx` ON `time_entries` (`project_id`,`date`);--> statement-breakpoint
CREATE TABLE `timesheets` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`week_start` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`submitted_at` text,
	`decided_by` text,
	`decided_at` text,
	`note` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `timesheets_emp_week` ON `timesheets` (`employee_id`,`week_start`);--> statement-breakpoint
CREATE INDEX `timesheets_status_idx` ON `timesheets` (`status`);