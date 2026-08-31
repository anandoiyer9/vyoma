CREATE TABLE `operator_case_files` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`incident_id` text NOT NULL,
	`controller` text NOT NULL,
	`narrative` text NOT NULL,
	`payload_json` text NOT NULL,
	`current_hash` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`rewritten` integer DEFAULT false NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `operator_case_files_incident_uq` ON `operator_case_files` (`incident_id`);--> statement-breakpoint
CREATE INDEX `operator_case_files_mission_idx` ON `operator_case_files` (`mission_id`,`created_at`);--> statement-breakpoint
DROP TABLE `weilliptic_receipts`;