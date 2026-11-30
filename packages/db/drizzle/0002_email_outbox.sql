CREATE TABLE `email_outbox` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoice_id` int NOT NULL,
	`to_address` varchar(190) NOT NULL,
	`subject` varchar(300) NOT NULL,
	`body` text NOT NULL,
	`created_at` datetime(0) NOT NULL,
	CONSTRAINT `email_outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `email_outbox` ADD CONSTRAINT `email_outbox_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `email_outbox_invoice_idx` ON `email_outbox` (`invoice_id`);