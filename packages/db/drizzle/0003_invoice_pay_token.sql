ALTER TABLE `invoices` ADD `pay_token` varchar(64);--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_pay_token_uq` UNIQUE(`pay_token`);