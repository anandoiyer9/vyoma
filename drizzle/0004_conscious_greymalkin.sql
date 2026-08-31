DROP INDEX IF EXISTS `offers_provider_id_uq`;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `offers_mission_provider_id_uq` ON `flight_offers` (`mission_id`,`provider`,`provider_offer_id`);
