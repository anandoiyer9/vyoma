import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const travelers = sqliteTable("travelers", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  emailAlias: text("email_alias").notNull(),
  passengerRef: text("passenger_ref").notNull(),
  synthetic: integer("synthetic", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const missions = sqliteTable("missions", {
  id: text("id").primaryKey(),
  travelerId: text("traveler_id").notNull().references(() => travelers.id),
  title: text("title").notNull(),
  intentText: text("intent_text").notNull(),
  status: text("status").notNull(),
  providerMode: text("provider_mode").notNull(),
  activeMandateVersion: integer("active_mandate_version").notNull().default(1),
  activePlanId: text("active_plan_id"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("missions_traveler_created_idx").on(table.travelerId, table.createdAt)]);

export const mandateVersions = sqliteTable("mandate_versions", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  version: integer("version").notNull(),
  promptVersion: text("prompt_version").notNull(),
  modelId: text("model_id"),
  responseId: text("response_id"),
  structuredJson: text("structured_json").notNull(),
  mandateHash: text("mandate_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("mandates_mission_version_uq").on(table.missionId, table.version)]);

export const dataGrants = sqliteTable("data_grants", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  principal: text("principal").notNull(),
  purpose: text("purpose").notNull(),
  fieldsJson: text("fields_json").notNull(),
  resourceRef: text("resource_ref").notNull(),
  expiresAt: text("expires_at").notNull(),
  revokedAt: text("revoked_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const agentDefinitions = sqliteTable("agent_definitions", {
  key: text("key").primaryKey(),
  displayName: text("display_name").notNull(),
  purpose: text("purpose").notNull(),
  inputSchema: text("input_schema").notNull(),
  outputSchema: text("output_schema").notNull(),
  authority: text("authority").notNull(),
});

export const agentTasks = sqliteTable("agent_tasks", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  agentKey: text("agent_key").notNull().references(() => agentDefinitions.key),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  attempt: integer("attempt").notNull().default(1),
  dataGrantId: text("data_grant_id").references(() => dataGrants.id),
  inputHash: text("input_hash").notNull(),
  outputHash: text("output_hash"),
  outputRef: text("output_ref"),
  errorCode: text("error_code"),
  safeError: text("safe_error"),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("tasks_mission_idx").on(table.missionId, table.createdAt)]);

export const taskDependencies = sqliteTable("task_dependencies", {
  taskId: text("task_id").notNull().references(() => agentTasks.id),
  dependsOnTaskId: text("depends_on_task_id").notNull().references(() => agentTasks.id),
}, (table) => [primaryKey({ columns: [table.taskId, table.dependsOnTaskId] })]);

export const handoffMessages = sqliteTable("handoff_messages", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  taskId: text("task_id").notNull().references(() => agentTasks.id),
  fromAgent: text("from_agent").notNull(),
  toAgent: text("to_agent").notNull(),
  messageType: text("message_type").notNull(),
  schemaVersion: text("schema_version").notNull(),
  purpose: text("purpose").notNull(),
  classification: text("classification").notNull(),
  dataGrantId: text("data_grant_id"),
  payloadJson: text("payload_json").notNull(),
  payloadHash: text("payload_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("handoffs_mission_idx").on(table.missionId, table.createdAt)]);

export const flightOffers = sqliteTable("flight_offers", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  provider: text("provider").notNull(),
  providerOfferId: text("provider_offer_id").notNull(),
  liveMode: integer("live_mode", { mode: "boolean" }).notNull().default(false),
  expiresAt: text("expires_at").notNull(),
  totalCents: integer("total_cents").notNull(),
  currency: text("currency").notNull(),
  detailJson: text("detail_json").notNull(),
  offerHash: text("offer_hash").notNull(),
  fetchedAt: text("fetched_at").notNull(),
}, (table) => [index("offers_mission_idx").on(table.missionId), uniqueIndex("offers_mission_provider_id_uq").on(table.missionId, table.provider, table.providerOfferId)]);

export const tripPlans = sqliteTable("trip_plans", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  version: integer("version").notNull(),
  recommendedOfferId: text("recommended_offer_id").notNull().references(() => flightOffers.id),
  alternativesJson: text("alternatives_json").notNull(),
  costJson: text("cost_json").notNull(),
  policyJson: text("policy_json").notNull(),
  planHash: text("plan_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("plans_mission_version_uq").on(table.missionId, table.version)]);

export const approvals = sqliteTable("approvals", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  planId: text("plan_id").notNull().references(() => tripPlans.id),
  travelerId: text("traveler_id").notNull().references(() => travelers.id),
  status: text("status").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull(),
  offerHash: text("offer_hash").notNull(),
  planHash: text("plan_hash").notNull(),
  expiresAt: text("expires_at").notNull(),
  approvalHash: text("approval_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const revalidationChecks = sqliteTable("revalidation_checks", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  approvalId: text("approval_id").notNull().references(() => approvals.id),
  providerOfferId: text("provider_offer_id").notNull(),
  status: text("status").notNull(),
  originalAmountCents: integer("original_amount_cents").notNull(),
  currentAmountCents: integer("current_amount_cents").notNull(),
  currentOfferHash: text("current_offer_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const paymentSessions = sqliteTable("payment_sessions", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  approvalId: text("approval_id").notNull().references(() => approvals.id),
  provider: text("provider").notNull(),
  externalId: text("external_id"),
  status: text("status").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull(),
  checkoutUrl: text("checkout_url"),
  authorityHash: text("authority_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const flightOrders = sqliteTable("flight_orders", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  provider: text("provider").notNull(),
  providerOrderId: text("provider_order_id"),
  status: text("status").notNull(),
  bookingReference: text("booking_reference"),
  totalCents: integer("total_cents").notNull(),
  currency: text("currency").notNull(),
  detailJson: text("detail_json").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const priceMonitors = sqliteTable("price_monitors", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  status: text("status").notNull(),
  thresholdPercent: integer("threshold_percent").notNull(),
  baselineCents: integer("baseline_cents").notNull(),
  lastPriceCents: integer("last_price_cents").notNull(),
  lastCheckedAt: text("last_checked_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const providerEvents = sqliteTable("provider_events", {
  providerEventId: text("provider_event_id").primaryKey(),
  provider: text("provider").notNull(),
  eventType: text("event_type").notNull(),
  payloadHash: text("payload_hash").notNull(),
  status: text("status").notNull(),
  receivedAt: text("received_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  processedAt: text("processed_at"),
});

export const evidenceObjects = sqliteTable("evidence_objects", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  kind: text("kind").notNull(),
  classification: text("classification").notNull(),
  contentRef: text("content_ref").notNull(),
  contentHash: text("content_hash").notNull(),
  metadataJson: text("metadata_json").notNull(),
  previousHash: text("previous_hash"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index("evidence_mission_idx").on(table.missionId, table.createdAt)]);

export const auditEvents = sqliteTable("audit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  missionId: text("mission_id").notNull().references(() => missions.id),
  sequence: integer("sequence").notNull(),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id").notNull(),
  action: text("action").notNull(),
  payloadJson: text("payload_json").notNull(),
  previousHash: text("previous_hash"),
  eventHash: text("event_hash").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("audit_mission_sequence_uq").on(table.missionId, table.sequence)]);

export const incidents = sqliteTable("incidents", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  summary: text("summary").notNull(),
  findingsJson: text("findings_json").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const operatorCaseFiles = sqliteTable("operator_case_files", {
  id: text("id").primaryKey(),
  missionId: text("mission_id").notNull().references(() => missions.id),
  incidentId: text("incident_id").notNull().references(() => incidents.id),
  controller: text("controller").notNull(),
  narrative: text("narrative").notNull(),
  payloadJson: text("payload_json").notNull(),
  currentHash: text("current_hash").notNull(),
  revision: integer("revision").notNull().default(1),
  rewritten: integer("rewritten", { mode: "boolean" }).notNull().default(false),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("operator_case_files_incident_uq").on(table.incidentId), index("operator_case_files_mission_idx").on(table.missionId, table.createdAt)]);

export const weillipticCaseReceipts = sqliteTable("weilliptic_case_receipts", {
  id: text("id").primaryKey(), missionId: text("mission_id").notNull().references(() => missions.id), incidentId: text("incident_id").notNull().references(() => incidents.id),
  receiptVersion: text("receipt_version").notNull(), subjectHash: text("subject_hash").notNull(), operatorCaseHash: text("operator_case_hash").notNull(), walletAddress: text("wallet_address").notNull(), chainStatus: text("chain_status").notNull(), transactionTicket: text("transaction_ticket").notNull(), blockHeight: integer("block_height").notNull().default(0), batchId: text("batch_id").notNull().default(""), txIndex: integer("tx_index").notNull().default(0), chainResultHash: text("chain_result_hash").notNull(), tamperVerdict: text("tamper_verdict").notNull().default("Match"), tcryptJson: text("tcrypt_json"), cerebrumJson: text("cerebrum_json"), recordedAt: text("recorded_at").notNull(), createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [uniqueIndex("weilliptic_case_receipts_incident_uq").on(table.incidentId), index("weilliptic_case_receipts_mission_idx").on(table.missionId, table.createdAt)]);
