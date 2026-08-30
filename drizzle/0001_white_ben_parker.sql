CREATE TABLE `weilliptic_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`incident_id` text NOT NULL,
	`receipt_version` text NOT NULL,
	`subject_hash` text NOT NULL,
	`wallet_address` text,
	`chain_status` text NOT NULL,
	`transaction_ticket` text,
	`block_height` integer,
	`batch_id` text,
	`tx_index` integer,
	`chain_result_hash` text,
	`failure_code` text,
	`recorded_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weilliptic_receipts_incident_uq` ON `weilliptic_receipts` (`incident_id`);--> statement-breakpoint
CREATE INDEX `weilliptic_receipts_mission_idx` ON `weilliptic_receipts` (`mission_id`,`created_at`);