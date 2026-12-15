ALTER TABLE `documents` ADD `contains_pay` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `employees` ADD `comp_access` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `employees` ADD `pay_confidential` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `org_settings` ADD `manager_pay_view` text DEFAULT 'chain' NOT NULL;--> statement-breakpoint
-- Existing HR people keep seeing pay; admins can take it away in Settings.
UPDATE `employees` SET `comp_access` = 1 WHERE `role` = 'hr';
--> statement-breakpoint
-- Personal offer letters, contracts and payroll papers carry pay.
UPDATE `documents` SET `contains_pay` = 1 WHERE `employee_id` IS NOT NULL AND `kind` IN ('offer', 'contract', 'payroll');
