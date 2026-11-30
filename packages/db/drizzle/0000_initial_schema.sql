CREATE TABLE `departments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organisation_id` varchar(32) NOT NULL,
	`name` varchar(120) NOT NULL,
	`kind` enum('internal','external') NOT NULL DEFAULT 'internal',
	`contact_name` varchar(120) NOT NULL,
	`contact_email` varchar(190) NOT NULL,
	CONSTRAINT `departments_id` PRIMARY KEY(`id`),
	CONSTRAINT `departments_org_name_uq` UNIQUE(`organisation_id`,`name`)
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organisation_id` varchar(32) NOT NULL,
	`department_id` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`location` varchar(120) NOT NULL,
	`starts_at` datetime(0) NOT NULL,
	`ends_at` datetime(0) NOT NULL,
	CONSTRAINT `events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoice_activity` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoice_id` int NOT NULL,
	`kind` enum('drafted','line_removed','sent','paid','voided') NOT NULL,
	`occurred_at` datetime(0) NOT NULL,
	`actor` varchar(120) NOT NULL,
	`detail` varchar(300),
	CONSTRAINT `invoice_activity_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoice_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoice_id` int NOT NULL,
	`permit_id` int NOT NULL,
	`description` varchar(200) NOT NULL,
	`ledger_code` varchar(32) NOT NULL,
	`service_date` date NOT NULL,
	`amount_cents` int NOT NULL,
	CONSTRAINT `invoice_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoice_number_sequences` (
	`organisation_id` varchar(32) NOT NULL,
	`year` smallint NOT NULL,
	`next_value` int NOT NULL,
	CONSTRAINT `invoice_number_sequences_organisation_id_year_pk` PRIMARY KEY(`organisation_id`,`year`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organisation_id` varchar(32) NOT NULL,
	`number` varchar(24) NOT NULL,
	`department_id` int NOT NULL,
	`ledger_code_id` int,
	`grouped_by` enum('department','ledger_code') NOT NULL,
	`status` enum('draft','sent','paid','void') NOT NULL DEFAULT 'draft',
	`period_start` date NOT NULL,
	`period_end` date NOT NULL,
	`subtotal_cents` int NOT NULL,
	`tax_rate_bps` smallint NOT NULL,
	`tax_cents` int NOT NULL,
	`total_cents` int NOT NULL,
	`issued_on` date,
	`due_on` date,
	`sent_at` datetime(0),
	`sent_to` varchar(190),
	`paid_at` datetime(0),
	`payment_reference` varchar(80),
	`voided_at` datetime(0),
	`void_reason` varchar(200),
	`created_at` datetime(0) NOT NULL,
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_number_uq` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `ledger_codes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organisation_id` varchar(32) NOT NULL,
	`department_id` int NOT NULL,
	`code` varchar(32) NOT NULL,
	`description` varchar(160) NOT NULL,
	CONSTRAINT `ledger_codes_id` PRIMARY KEY(`id`),
	CONSTRAINT `ledger_codes_org_code_uq` UNIQUE(`organisation_id`,`code`)
);
--> statement-breakpoint
CREATE TABLE `organisations` (
	`id` varchar(32) NOT NULL,
	`name` varchar(120) NOT NULL,
	`site` varchar(120) NOT NULL,
	`invoice_prefix` varchar(8) NOT NULL,
	`timezone` varchar(64) NOT NULL DEFAULT 'America/Regina',
	`currency` char(3) NOT NULL DEFAULT 'CAD',
	`payment_terms_days` smallint NOT NULL DEFAULT 30,
	`gst_number` varchar(20),
	`remit_to` varchar(400) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `organisations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `permits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organisation_id` varchar(32) NOT NULL,
	`confirmation_number` varchar(12) NOT NULL,
	`plate` varchar(10) NOT NULL,
	`region` char(2) NOT NULL,
	`permit_type` enum('daily_visitor','event','multi_day','contractor') NOT NULL,
	`location` varchar(80) NOT NULL,
	`reference_code_id` int NOT NULL,
	`event_id` int,
	`starts_at` datetime(0) NOT NULL,
	`ends_at` datetime(0) NOT NULL,
	`amount_cents` int NOT NULL,
	`status` enum('active','expired','voided') NOT NULL DEFAULT 'active',
	`invoice_id` int,
	CONSTRAINT `permits_id` PRIMARY KEY(`id`),
	CONSTRAINT `permits_confirmation_uq` UNIQUE(`confirmation_number`)
);
--> statement-breakpoint
CREATE TABLE `reference_codes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organisation_id` varchar(32) NOT NULL,
	`ledger_code_id` int NOT NULL,
	`code` varchar(32) NOT NULL,
	`description` varchar(160) NOT NULL,
	CONSTRAINT `reference_codes_id` PRIMARY KEY(`id`),
	CONSTRAINT `reference_codes_org_code_uq` UNIQUE(`organisation_id`,`code`)
);
--> statement-breakpoint
ALTER TABLE `departments` ADD CONSTRAINT `departments_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `events` ADD CONSTRAINT `events_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `events` ADD CONSTRAINT `events_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_activity` ADD CONSTRAINT `invoice_activity_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_permit_id_permits_id_fk` FOREIGN KEY (`permit_id`) REFERENCES `permits`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoice_number_sequences` ADD CONSTRAINT `invoice_number_sequences_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_ledger_code_id_ledger_codes_id_fk` FOREIGN KEY (`ledger_code_id`) REFERENCES `ledger_codes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_codes` ADD CONSTRAINT `ledger_codes_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_codes` ADD CONSTRAINT `ledger_codes_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `permits` ADD CONSTRAINT `permits_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `permits` ADD CONSTRAINT `permits_reference_code_id_reference_codes_id_fk` FOREIGN KEY (`reference_code_id`) REFERENCES `reference_codes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `permits` ADD CONSTRAINT `permits_event_id_events_id_fk` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reference_codes` ADD CONSTRAINT `reference_codes_organisation_id_organisations_id_fk` FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reference_codes` ADD CONSTRAINT `reference_codes_ledger_code_id_ledger_codes_id_fk` FOREIGN KEY (`ledger_code_id`) REFERENCES `ledger_codes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `events_org_starts_idx` ON `events` (`organisation_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `invoice_activity_invoice_idx` ON `invoice_activity` (`invoice_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `invoice_lines_invoice_idx` ON `invoice_lines` (`invoice_id`);--> statement-breakpoint
CREATE INDEX `invoices_org_status_idx` ON `invoices` (`organisation_id`,`status`);--> statement-breakpoint
CREATE INDEX `invoices_org_due_idx` ON `invoices` (`organisation_id`,`due_on`);--> statement-breakpoint
CREATE INDEX `permits_org_starts_idx` ON `permits` (`organisation_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `permits_reference_code_idx` ON `permits` (`reference_code_id`);--> statement-breakpoint
CREATE INDEX `permits_invoice_idx` ON `permits` (`invoice_id`);--> statement-breakpoint
CREATE INDEX `permits_plate_idx` ON `permits` (`plate`);