CREATE TABLE `trash` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`payload` text NOT NULL,
	`expires_at` text NOT NULL
);
