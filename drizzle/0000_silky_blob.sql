CREATE TABLE `agent_definitions` (
	`key` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`purpose` text NOT NULL,
	`input_schema` text NOT NULL,
	`output_schema` text NOT NULL,
	`authority` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `agent_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`agent_key` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`attempt` integer DEFAULT 1 NOT NULL,
	`data_grant_id` text,
	`input_hash` text NOT NULL,
	`output_hash` text,
	`output_ref` text,
	`error_code` text,
	`safe_error` text,
	`started_at` text,
	`completed_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`agent_key`) REFERENCES `agent_definitions`(`key`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`data_grant_id`) REFERENCES `data_grants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tasks_mission_idx` ON `agent_tasks` (`mission_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`traveler_id` text NOT NULL,
	`status` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`offer_hash` text NOT NULL,
	`plan_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`approval_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`plan_id`) REFERENCES `trip_plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`traveler_id`) REFERENCES `travelers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`mission_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`payload_json` text NOT NULL,
	`previous_hash` text,
	`event_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audit_mission_sequence_uq` ON `audit_events` (`mission_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `data_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`principal` text NOT NULL,
	`purpose` text NOT NULL,
	`fields_json` text NOT NULL,
	`resource_ref` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `evidence_objects` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`kind` text NOT NULL,
	`classification` text NOT NULL,
	`content_ref` text NOT NULL,
	`content_hash` text NOT NULL,
	`metadata_json` text NOT NULL,
	`previous_hash` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `evidence_mission_idx` ON `evidence_objects` (`mission_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `flight_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_offer_id` text NOT NULL,
	`live_mode` integer DEFAULT false NOT NULL,
	`expires_at` text NOT NULL,
	`total_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`detail_json` text NOT NULL,
	`offer_hash` text NOT NULL,
	`fetched_at` text NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `offers_mission_idx` ON `flight_offers` (`mission_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `offers_provider_id_uq` ON `flight_offers` (`provider`,`provider_offer_id`);--> statement-breakpoint
CREATE TABLE `flight_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_order_id` text,
	`status` text NOT NULL,
	`booking_reference` text,
	`total_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`detail_json` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `handoff_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`task_id` text NOT NULL,
	`from_agent` text NOT NULL,
	`to_agent` text NOT NULL,
	`message_type` text NOT NULL,
	`schema_version` text NOT NULL,
	`purpose` text NOT NULL,
	`classification` text NOT NULL,
	`data_grant_id` text,
	`payload_json` text NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `agent_tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `handoffs_mission_idx` ON `handoff_messages` (`mission_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`summary` text NOT NULL,
	`findings_json` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `mandate_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`version` integer NOT NULL,
	`prompt_version` text NOT NULL,
	`model_id` text,
	`response_id` text,
	`structured_json` text NOT NULL,
	`mandate_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mandates_mission_version_uq` ON `mandate_versions` (`mission_id`,`version`);--> statement-breakpoint
CREATE TABLE `missions` (
	`id` text PRIMARY KEY NOT NULL,
	`traveler_id` text NOT NULL,
	`title` text NOT NULL,
	`intent_text` text NOT NULL,
	`status` text NOT NULL,
	`provider_mode` text NOT NULL,
	`active_mandate_version` integer DEFAULT 1 NOT NULL,
	`active_plan_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`traveler_id`) REFERENCES `travelers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `missions_traveler_created_idx` ON `missions` (`traveler_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `payment_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`approval_id` text NOT NULL,
	`provider` text NOT NULL,
	`external_id` text,
	`status` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`checkout_url` text,
	`authority_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approvals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `price_monitors` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`status` text NOT NULL,
	`threshold_percent` integer NOT NULL,
	`baseline_cents` integer NOT NULL,
	`last_price_cents` integer NOT NULL,
	`last_checked_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `provider_events` (
	`provider_event_id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`event_type` text NOT NULL,
	`payload_hash` text NOT NULL,
	`status` text NOT NULL,
	`received_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`processed_at` text
);
--> statement-breakpoint
CREATE TABLE `revalidation_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`approval_id` text NOT NULL,
	`provider_offer_id` text NOT NULL,
	`status` text NOT NULL,
	`original_amount_cents` integer NOT NULL,
	`current_amount_cents` integer NOT NULL,
	`current_offer_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `approvals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `task_dependencies` (
	`task_id` text NOT NULL,
	`depends_on_task_id` text NOT NULL,
	PRIMARY KEY(`task_id`, `depends_on_task_id`),
	FOREIGN KEY (`task_id`) REFERENCES `agent_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`depends_on_task_id`) REFERENCES `agent_tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `travelers` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`email_alias` text NOT NULL,
	`passenger_ref` text NOT NULL,
	`synthetic` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trip_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`version` integer NOT NULL,
	`recommended_offer_id` text NOT NULL,
	`alternatives_json` text NOT NULL,
	`cost_json` text NOT NULL,
	`policy_json` text NOT NULL,
	`plan_hash` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recommended_offer_id`) REFERENCES `flight_offers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_mission_version_uq` ON `trip_plans` (`mission_id`,`version`);