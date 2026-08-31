CREATE TABLE `weilliptic_case_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`incident_id` text NOT NULL,
	`receipt_version` text NOT NULL,
	`subject_hash` text NOT NULL,
	`operator_case_hash` text NOT NULL,
	`wallet_address` text NOT NULL,
	`chain_status` text NOT NULL,
	`transaction_ticket` text NOT NULL,
	`block_height` integer DEFAULT 0 NOT NULL,
	`batch_id` text DEFAULT '' NOT NULL,
	`tx_index` integer DEFAULT 0 NOT NULL,
	`chain_result_hash` text NOT NULL,
	`tamper_verdict` text DEFAULT 'Match' NOT NULL,
	`tcrypt_json` text,
	`cerebrum_json` text,
	`recorded_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weilliptic_case_receipts_incident_uq` ON `weilliptic_case_receipts` (`incident_id`);--> statement-breakpoint
CREATE INDEX `weilliptic_case_receipts_mission_idx` ON `weilliptic_case_receipts` (`mission_id`,`created_at`);