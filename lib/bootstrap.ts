import { runtimeEnv } from "./runtime-env";
import { canonicalJson } from "./crypto";

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS travelers (id text PRIMARY KEY NOT NULL, display_name text NOT NULL, email_alias text NOT NULL, passenger_ref text NOT NULL, synthetic integer DEFAULT true NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS missions (id text PRIMARY KEY NOT NULL, traveler_id text NOT NULL REFERENCES travelers(id), title text NOT NULL, intent_text text NOT NULL, status text NOT NULL, provider_mode text NOT NULL, active_mandate_version integer DEFAULT 1 NOT NULL, active_plan_id text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS missions_traveler_created_idx ON missions (traveler_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS mandate_versions (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), version integer NOT NULL, prompt_version text NOT NULL, model_id text, response_id text, structured_json text NOT NULL, mandate_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS mandates_mission_version_uq ON mandate_versions (mission_id, version)`,
  `CREATE TABLE IF NOT EXISTS data_grants (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), principal text NOT NULL, purpose text NOT NULL, fields_json text NOT NULL, resource_ref text NOT NULL, expires_at text NOT NULL, revoked_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS agent_definitions (key text PRIMARY KEY NOT NULL, display_name text NOT NULL, purpose text NOT NULL, input_schema text NOT NULL, output_schema text NOT NULL, authority text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS agent_tasks (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), agent_key text NOT NULL REFERENCES agent_definitions(key), kind text NOT NULL, status text NOT NULL, attempt integer DEFAULT 1 NOT NULL, data_grant_id text REFERENCES data_grants(id), input_hash text NOT NULL, output_hash text, output_ref text, error_code text, safe_error text, started_at text, completed_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS tasks_mission_idx ON agent_tasks (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS task_dependencies (task_id text NOT NULL REFERENCES agent_tasks(id), depends_on_task_id text NOT NULL REFERENCES agent_tasks(id), PRIMARY KEY(task_id, depends_on_task_id))`,
  `CREATE TABLE IF NOT EXISTS handoff_messages (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), task_id text NOT NULL REFERENCES agent_tasks(id), from_agent text NOT NULL, to_agent text NOT NULL, message_type text NOT NULL, schema_version text NOT NULL, purpose text NOT NULL, classification text NOT NULL, data_grant_id text, payload_json text NOT NULL, payload_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS handoffs_mission_idx ON handoff_messages (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS flight_offers (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), provider text NOT NULL, provider_offer_id text NOT NULL, live_mode integer DEFAULT false NOT NULL, expires_at text NOT NULL, total_cents integer NOT NULL, currency text NOT NULL, detail_json text NOT NULL, offer_hash text NOT NULL, fetched_at text NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS offers_mission_idx ON flight_offers (mission_id)`,
  `DROP INDEX IF EXISTS offers_provider_id_uq`,
  `CREATE UNIQUE INDEX IF NOT EXISTS offers_mission_provider_id_uq ON flight_offers (mission_id, provider, provider_offer_id)`,
  `CREATE TABLE IF NOT EXISTS trip_plans (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), version integer NOT NULL, recommended_offer_id text NOT NULL REFERENCES flight_offers(id), alternatives_json text NOT NULL, cost_json text NOT NULL, policy_json text NOT NULL, plan_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS plans_mission_version_uq ON trip_plans (mission_id, version)`,
  `CREATE TABLE IF NOT EXISTS approvals (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), plan_id text NOT NULL REFERENCES trip_plans(id), traveler_id text NOT NULL REFERENCES travelers(id), status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, offer_hash text NOT NULL, plan_hash text NOT NULL, expires_at text NOT NULL, approval_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS revalidation_checks (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), approval_id text NOT NULL REFERENCES approvals(id), provider_offer_id text NOT NULL, status text NOT NULL, original_amount_cents integer NOT NULL, current_amount_cents integer NOT NULL, current_offer_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS payment_sessions (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), approval_id text NOT NULL REFERENCES approvals(id), provider text NOT NULL, external_id text, status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, checkout_url text, authority_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS flight_orders (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), provider text NOT NULL, provider_order_id text, status text NOT NULL, booking_reference text, total_cents integer NOT NULL, currency text NOT NULL, detail_json text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS price_monitors (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), status text NOT NULL, threshold_percent integer NOT NULL, baseline_cents integer NOT NULL, last_price_cents integer NOT NULL, last_checked_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS provider_events (provider_event_id text PRIMARY KEY NOT NULL, provider text NOT NULL, event_type text NOT NULL, payload_hash text NOT NULL, status text NOT NULL, received_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, processed_at text)`,
  `CREATE TABLE IF NOT EXISTS evidence_objects (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), kind text NOT NULL, classification text NOT NULL, content_ref text NOT NULL, content_hash text NOT NULL, metadata_json text NOT NULL, previous_hash text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS evidence_mission_idx ON evidence_objects (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS audit_events (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, mission_id text NOT NULL REFERENCES missions(id), sequence integer NOT NULL, actor_type text NOT NULL, actor_id text NOT NULL, action text NOT NULL, payload_json text NOT NULL, previous_hash text, event_hash text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS audit_mission_sequence_uq ON audit_events (mission_id, sequence)`,
  `CREATE TABLE IF NOT EXISTS incidents (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), kind text NOT NULL, status text NOT NULL, summary text NOT NULL, findings_json text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS operator_case_files (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), incident_id text NOT NULL REFERENCES incidents(id), controller text NOT NULL, narrative text NOT NULL, payload_json text NOT NULL, current_hash text NOT NULL, revision integer DEFAULT 1 NOT NULL, rewritten integer DEFAULT false NOT NULL, updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS operator_case_files_incident_uq ON operator_case_files (incident_id)`,
  `CREATE INDEX IF NOT EXISTS operator_case_files_mission_idx ON operator_case_files (mission_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS weilliptic_case_receipts (id text PRIMARY KEY NOT NULL, mission_id text NOT NULL REFERENCES missions(id), incident_id text NOT NULL REFERENCES incidents(id), receipt_version text NOT NULL, subject_hash text NOT NULL, operator_case_hash text NOT NULL, wallet_address text NOT NULL, chain_status text NOT NULL, transaction_ticket text NOT NULL, block_height integer DEFAULT 0 NOT NULL, batch_id text DEFAULT '' NOT NULL, tx_index integer DEFAULT 0 NOT NULL, chain_result_hash text NOT NULL, tamper_verdict text DEFAULT 'Match' NOT NULL, tcrypt_json text, cerebrum_json text, recorded_at text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS weilliptic_case_receipts_incident_uq ON weilliptic_case_receipts (incident_id)`,
  `CREATE INDEX IF NOT EXISTS weilliptic_case_receipts_mission_idx ON weilliptic_case_receipts (mission_id, created_at)`,
];

const agents = [
  ["mandate.interpreter@1", "Mandate interpreter", "Translate traveler intent into a typed constraint set", "vyoma.intent.v1", "vyoma.mandate.v1", "propose_only"],
  ["airport.radius@1", "Airport radius", "Evaluate viable origin airports and ground costs", "vyoma.mandate.v1", "vyoma.airport-options.v1", "read_only"],
  ["date.flex@1", "Date flexibility", "Generate bounded date combinations", "vyoma.mandate.v1", "vyoma.date-grid.v1", "read_only"],
  ["offer.discovery@1", "Offer discovery", "Request bookable flight offers from configured providers", "vyoma.search-request.v1", "vyoma.offer-set.v1", "provider_read_only"],
  ["fare.rules@1", "Fare rules", "Surface baggage, change, refund, and transfer conditions", "vyoma.offer-set.v1", "vyoma.fare-findings.v1", "block_or_warn"],
  ["trip.cost@1", "True trip cost", "Calculate fare, ancillary, ground, time, and risk cost", "vyoma.offer-set.v1", "vyoma.costed-offers.v1", "calculate_only"],
  ["itinerary.composer@1", "Itinerary composer", "Recommend an eligible plan and alternatives", "vyoma.costed-offers.v1", "vyoma.trip-plan.v1", "recommend_only"],
  ["authorization.gate@1", "Authorization gate", "Bind customer approval to one offer and maximum amount", "vyoma.approval-request.v1", "vyoma.authority.v1", "customer_action_required"],
  ["offer.revalidator@1", "Offer revalidator", "Confirm current price and conditions immediately before payment", "vyoma.authority.v1", "vyoma.revalidation.v1", "block_on_change"],
  ["payment.steward@1", "Payment steward", "Create a payment session within exact approved authority", "vyoma.revalidation.v1", "vyoma.payment-session.v1", "approved_amount_only"],
  ["order.steward@1", "Order steward", "Create or reconcile airline orders from verified events", "vyoma.provider-event.v1", "vyoma.flight-order.v1", "verified_events_only"],
  ["incident.investigator@1", "Incident investigator", "Reconstruct failures from committed evidence", "vyoma.evidence-graph.v1", "vyoma.findings.v1", "read_only"],
  ["thirdparty.travel-assistant@2", "Installed travel assistant", "Execute traveler-directed booking tasks from an independently installed assistant", "vyoma.delegated-trip.v1", "vyoma.booking-request.v1", "mandate_bound_only"],
] as const;

let initialization: Promise<void> | undefined;

async function initialize() {
  const { DB, EVIDENCE } = runtimeEnv();
  if (!DB) throw new Error("D1 binding DB is unavailable");
  await DB.batch(schemaStatements.map((statement) => DB.prepare(statement)));
  await DB.batch([
    DB.prepare("INSERT OR IGNORE INTO travelers (id, display_name, email_alias, passenger_ref, synthetic) VALUES (?, ?, ?, ?, 1)").bind("traveler_maya", "Maya Thompson", "m•••@example.test", "r2://EVIDENCE/vault/traveler_maya.json"),
    ...agents.map((agent) => DB.prepare("INSERT OR IGNORE INTO agent_definitions (key, display_name, purpose, input_schema, output_schema, authority) VALUES (?, ?, ?, ?, ?, ?)").bind(...agent)),
  ]);
  if (EVIDENCE) {
    const existing = await EVIDENCE.head("vault/traveler_maya.json");
    if (!existing) await EVIDENCE.put("vault/traveler_maya.json", canonicalJson({
      synthetic: true,
      legalName: { given: "Maya", family: "Thompson" },
      dateOfBirth: "1991-04-18",
      gender: "f",
      email: "maya.thompson@example.test",
      phone: "+15555550144",
      document: { type: "passport", issuingCountry: "US", lastFour: "4821", fullNumberStored: false },
    }), { customMetadata: { classification: "restricted", subject: "traveler_maya" }, httpMetadata: { contentType: "application/json" } });
  }
}

export async function ensureDatabase() {
  initialization ??= initialize().catch((error) => { initialization = undefined; throw error; });
  return initialization;
}
