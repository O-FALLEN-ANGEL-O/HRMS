ALTER TABLE `documents` ADD `expires_on` text;--> statement-breakpoint
CREATE INDEX `documents_expires_idx` ON `documents` (`expires_on`);