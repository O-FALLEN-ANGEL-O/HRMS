CREATE TABLE `poll_options` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`label` text NOT NULL,
	`idx` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `poll_votes` (
	`post_id` text NOT NULL,
	`option_id` text NOT NULL,
	`employee_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `poll_votes_pk` ON `poll_votes` (`post_id`,`employee_id`);--> statement-breakpoint
CREATE TABLE `post_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`author_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `post_comments_post_idx` ON `post_comments` (`post_id`);--> statement-breakpoint
CREATE TABLE `post_media` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`mime` text NOT NULL,
	`data` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `post_reactions` (
	`post_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`emoji` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `post_reactions_pk` ON `post_reactions` (`post_id`,`employee_id`,`emoji`);--> statement-breakpoint
CREATE TABLE `post_recipients` (
	`post_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`read_at` text,
	`ack_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `post_recipients_pk` ON `post_recipients` (`post_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `post_recipients_emp_idx` ON `post_recipients` (`employee_id`);--> statement-breakpoint
CREATE TABLE `wishes` (
	`id` text PRIMARY KEY NOT NULL,
	`from_id` text NOT NULL,
	`to_id` text NOT NULL,
	`kind` text NOT NULL,
	`year` integer NOT NULL,
	`message` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wishes_once` ON `wishes` (`from_id`,`to_id`,`kind`,`year`);--> statement-breakpoint
CREATE INDEX `wishes_to_idx` ON `wishes` (`to_id`);--> statement-breakpoint
ALTER TABLE `announcements` ADD `kind` text DEFAULT 'announcement' NOT NULL;--> statement-breakpoint
ALTER TABLE `announcements` ADD `audience` text DEFAULT '{"all":true}' NOT NULL;--> statement-breakpoint
ALTER TABLE `announcements` ADD `requires_ack` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `announcements` ADD `urgent` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `announcements` ADD `allow_comments` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `announcements` ADD `publish_at` text;--> statement-breakpoint
ALTER TABLE `announcements` ADD `expires_at` text;--> statement-breakpoint
ALTER TABLE `announcements` ADD `delivered` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `announcements_due_idx` ON `announcements` (`delivered`,`publish_at`);