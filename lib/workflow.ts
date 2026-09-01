import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  agentDefinitions, agentTasks, approvals, auditEvents, dataGrants, evidenceObjects,
  flightOffers, flightOrders, handoffMessages, incidents, mandateVersions, missions,
  paymentSessions, priceMonitors, revalidationChecks, taskDependencies, travelers, tripPlans,
  operatorCaseFiles,
  weillipticCaseReceipts,
} from "../db/schema";
import { ensureDatabase } from "./bootstrap";
import type { CostedOffer, FlightMandate, FlightOffer } from "./contracts";
import { parseJson } from "./contracts";
import { canonicalJson, id, isoNow, sha256 } from "./crypto";
import { appendAudit, appendEvidence, verifyAuditChain } from "./ledger";
import { resolveMandate } from "./openai";
import { completeCerebrumCheckpoint, type CerebrumProof, type HumanRecourseDecision, issueRecourseReceipt, protectWithTcrypt, startCerebrumCheckpoint } from "./weilliptic";
import { rankOffers } from "./policy";
import { revalidateProviderOffer, searchFlightOffers } from "./provider";

const TRAVELER_ID = "traveler_maya";

async function createHandoff(args: { missionId: string; taskId: string; fromAgent: string; toAgent: string; messageType: string; purpose: string; classification?: string; dataGrantId?: string | null; payload: unknown }) {
  const payloadJson = canonicalJson(args.payload);
  const payloadHash = await sha256(payloadJson);
  const messageId = id("msg");
  await getDb().insert(handoffMessages).values({ id: messageId, missionId: args.missionId, taskId: args.taskId, fromAgent: args.fromAgent, toAgent: args.toAgent, messageType: args.messageType, schemaVersion: "vyoma.agent-handoff.v1", purpose: args.purpose, classification: args.classification ?? "internal", dataGrantId: args.dataGrantId ?? null, payloadJson, payloadHash, createdAt: isoNow() });
  await appendAudit({ missionId: args.missionId, actorType: "agent", actorId: args.fromAgent, action: "agent.handoff.created", payload: { messageId, toAgent: args.toAgent, messageType: args.messageType, purpose: args.purpose, payloadHash, classification: args.classification ?? "internal" } });
  return { messageId, payloadHash };
}

async function runTask<T>(args: { missionId: string; agentKey: string; kind: string; input: unknown; dependencies?: string[]; dataGrantId?: string | null; outputKind: string; classification?: string; execute: () => T | Promise<T> }) {
  const db = getDb();
  const taskId = id("task");
  const startedAt = isoNow();
  const inputHash = await sha256(args.input);
  await db.insert(agentTasks).values({ id: taskId, missionId: args.missionId, agentKey: args.agentKey, kind: args.kind, status: "running", attempt: 1, dataGrantId: args.dataGrantId ?? null, inputHash, startedAt, createdAt: startedAt });
  if (args.dependencies?.length) await db.insert(taskDependencies).values(args.dependencies.map((dependsOnTaskId) => ({ taskId, dependsOnTaskId })));
  await appendAudit({ missionId: args.missionId, actorType: "agent", actorId: args.agentKey, action: "agent.task.started", payload: { taskId, kind: args.kind, inputHash } });
  try {
    const output = await args.execute();
    const outputHash = await sha256(output);
    const evidence = await appendEvidence({ missionId: args.missionId, kind: args.outputKind, classification: args.classification ?? "internal", body: output, metadata: { taskId, agentKey: args.agentKey, inputHash, outputHash } });
    await db.update(agentTasks).set({ status: "completed", outputHash, outputRef: evidence.id, completedAt: isoNow() }).where(eq(agentTasks.id, taskId));
    await appendAudit({ missionId: args.missionId, actorType: "agent", actorId: args.agentKey, action: "agent.task.completed", payload: { taskId, outputHash, evidenceId: evidence.id } });
    return { taskId, output, outputHash, evidenceId: evidence.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent task failed";
    const errorCode = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : message.split(":", 1)[0];
    await db.update(agentTasks).set({ status: "failed", errorCode, safeError: message.slice(0, 240), completedAt: isoNow() }).where(eq(agentTasks.id, taskId));
    await appendAudit({ missionId: args.missionId, actorType: "agent", actorId: args.agentKey, action: "agent.task.failed", payload: { taskId, errorCode } });
    throw error;
  }
}

export async function createMission(args: { intent: string; template?: string }) {
  await ensureDatabase();
  const intent = args.intent.trim();
  if (!intent) throw new Error("intent_required");
  const db = getDb();
  const missionId = id("mission");
  const taskId = id("task");
  const grantId = id("grant");
  const now = isoNow();
  const inputHash = await sha256({ intent, template: args.template ?? null });
  await db.insert(missions).values({ id: missionId, travelerId: TRAVELER_ID, title: "Interpreting trip mandate", intentText: intent, status: "interpreting", providerMode: args.template === "tokyo" ? "vyoma-sandbox" : "openai+duffel", createdAt: now, updatedAt: now });
  await db.insert(dataGrants).values({ id: grantId, missionId, principal: "mandate.interpreter@1", purpose: "interpret_travel_preferences", fieldsJson: canonicalJson(["route_preferences", "budget", "date_window", "risk_preferences"]), resourceRef: missionId, expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(), createdAt: now });
  await db.insert(agentTasks).values({ id: taskId, missionId, agentKey: "mandate.interpreter@1", kind: "mandate_interpretation", status: "running", attempt: 1, dataGrantId: grantId, inputHash, startedAt: now, createdAt: now });
  await appendAudit({ missionId, actorType: "traveler", actorId: TRAVELER_ID, action: "mission.created", payload: { intentHash: await sha256(intent), template: args.template ?? null } });
  try {
    const resolution = await resolveMandate(intent, args.template);
    const mandateHash = await sha256(resolution.mandate);
    const mandateId = id("mandate");
    const evidence = await appendEvidence({ missionId, kind: "traveler_mandate", classification: "confidential", body: { intent, structured: resolution.mandate }, metadata: { promptVersion: resolution.promptVersion, modelId: resolution.modelId, responseId: resolution.responseId, providerMode: resolution.providerMode } });
    await db.insert(mandateVersions).values({ id: mandateId, missionId, version: 1, promptVersion: resolution.promptVersion, modelId: resolution.modelId, responseId: resolution.responseId, structuredJson: canonicalJson(resolution.mandate), mandateHash, createdAt: isoNow() });
    await db.update(agentTasks).set({ status: "completed", outputHash: mandateHash, outputRef: evidence.id, completedAt: isoNow() }).where(eq(agentTasks.id, taskId));
    await db.update(missions).set({ title: resolution.mandate.title, status: "mandate_ready", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await createHandoff({ missionId, taskId, fromAgent: "mandate.interpreter@1", toAgent: "airport.radius@1+date.flex@1", messageType: "mandate_ready", purpose: "bound_search_space", classification: "confidential", dataGrantId: grantId, payload: { mandateRef: mandateId, mandateHash, version: 1 } });
    await appendAudit({ missionId, actorType: "agent", actorId: "mandate.interpreter@1", action: "mandate.version.created", payload: { mandateId, mandateHash, promptVersion: resolution.promptVersion, modelId: resolution.modelId } });
    return getMissionView(missionId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mandate interpretation failed";
    const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "mandate_failed";
    await db.update(agentTasks).set({ status: "failed", errorCode: code, safeError: message.slice(0, 240), completedAt: isoNow() }).where(eq(agentTasks.id, taskId));
    await db.update(missions).set({ status: "failed", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "agent", actorId: "mandate.interpreter@1", action: "agent.task.failed", payload: { taskId, errorCode: code } });
    throw Object.assign(error instanceof Error ? error : new Error(message), { missionId });
  }
}

export async function runMission(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  if (["awaiting_approval", "approved", "revalidated", "checkout_created", "paid", "ordered"].includes(mission.status)) return getMissionView(missionId);
  if (mission.status !== "mandate_ready") throw new Error(`mission_not_runnable:${mission.status}`);
  const [mandateRow] = await db.select().from(mandateVersions).where(and(eq(mandateVersions.missionId, missionId), eq(mandateVersions.version, mission.activeMandateVersion))).limit(1);
  const [grant] = await db.select().from(dataGrants).where(eq(dataGrants.missionId, missionId)).limit(1);
  const [mandateTask] = await db.select().from(agentTasks).where(and(eq(agentTasks.missionId, missionId), eq(agentTasks.agentKey, "mandate.interpreter@1"))).limit(1);
  if (!mandateRow || !grant || !mandateTask) throw new Error("workflow_prerequisite_missing");
  const mandate = parseJson<FlightMandate>(mandateRow.structuredJson);
  await db.update(missions).set({ status: "searching", updatedAt: isoNow() }).where(eq(missions.id, missionId));
  await appendAudit({ missionId, actorType: "system", actorId: "vyoma.orchestrator@1", action: "workflow.started", payload: { mandateHash: mandateRow.mandateHash, providerMode: mission.providerMode } });
  try {
    const airports = await runTask({ missionId, agentKey: "airport.radius@1", kind: "airport_scope", input: { origins: mandate.origins, passengerRef: TRAVELER_ID }, dependencies: [mandateTask.id], dataGrantId: grant.id, outputKind: "airport_scope", execute: () => mandate.origins.map((code) => ({ code, groundCostCents: code === "SFO" ? 2800 : code === "SJC" ? 8200 : 6100, approved: true })) });
    const dates = await runTask({ missionId, agentKey: "date.flex@1", kind: "date_grid", input: { outbound: [mandate.outboundStart, mandate.outboundEnd], inbound: [mandate.returnStart, mandate.returnEnd] }, dependencies: [mandateTask.id], outputKind: "date_grid", execute: () => [0, 2, 4].flatMap((outOffset) => [0, 2].map((returnOffset) => ({ outbound: new Date(Date.parse(mandate.outboundStart) + outOffset * 86_400_000).toISOString().slice(0, 10), inbound: new Date(Date.parse(mandate.returnStart) + returnOffset * 86_400_000).toISOString().slice(0, 10) }))) });
    await createHandoff({ missionId, taskId: airports.taskId, fromAgent: "airport.radius@1", toAgent: "offer.discovery@1", messageType: "airport_scope_ready", purpose: "request_offers", dataGrantId: grant.id, payload: { evidenceRef: airports.evidenceId, outputHash: airports.outputHash } });
    await createHandoff({ missionId, taskId: dates.taskId, fromAgent: "date.flex@1", toAgent: "offer.discovery@1", messageType: "date_grid_ready", purpose: "request_offers", payload: { evidenceRef: dates.evidenceId, combinationCount: dates.output.length, outputHash: dates.outputHash } });
    const discovery = await runTask({ missionId, agentKey: "offer.discovery@1", kind: "provider_offer_search", input: { airportHash: airports.outputHash, dateHash: dates.outputHash, passengerCount: mandate.passengerCount }, dependencies: [airports.taskId, dates.taskId], outputKind: "provider_offer_set", execute: () => searchFlightOffers(mandate, mission.providerMode === "vyoma-sandbox" ? "sandbox" : "duffel") });
    const stored: Array<FlightOffer & { storedOfferId: string; offerHash: string }> = [];
    for (const offer of discovery.output) {
      const storedOfferId = id("offer");
      const offerHash = await sha256(offer);
      await db.insert(flightOffers).values({ id: storedOfferId, missionId, provider: offer.provider, providerOfferId: offer.providerOfferId, liveMode: offer.liveMode, expiresAt: offer.expiresAt, totalCents: offer.totalCents, currency: offer.currency, detailJson: canonicalJson(offer), offerHash, fetchedAt: isoNow() });
      stored.push({ ...offer, storedOfferId, offerHash });
    }
    await createHandoff({ missionId, taskId: discovery.taskId, fromAgent: "offer.discovery@1", toAgent: "fare.rules@1+trip.cost@1", messageType: "offer_set_ready", purpose: "evaluate_bookable_offers", payload: { evidenceRef: discovery.evidenceId, offerRefs: stored.map((offer) => offer.storedOfferId), offerHashes: stored.map((offer) => offer.offerHash) } });
    const rules = await runTask({ missionId, agentKey: "fare.rules@1", kind: "fare_rule_evaluation", input: { offerHashes: stored.map((offer) => offer.offerHash), mandateHash: mandateRow.mandateHash }, dependencies: [discovery.taskId], outputKind: "fare_rule_findings", execute: () => stored.map((offer) => ({ offerId: offer.storedOfferId, providerOfferId: offer.providerOfferId, refundable: offer.refundable, changeable: offer.changeable, checkedBagsIncluded: offer.checkedBagsIncluded, selfTransfer: offer.selfTransfer, separateTickets: offer.separateTickets, hiddenCity: offer.hiddenCity, warnings: offer.warnings })) });
    const costing = await runTask({ missionId, agentKey: "trip.cost@1", kind: "true_trip_cost", input: { offerHashes: stored.map((offer) => offer.offerHash), mandateHash: mandateRow.mandateHash }, dependencies: [discovery.taskId], outputKind: "costed_offer_set", execute: () => rankOffers(stored, mandate) });
    await createHandoff({ missionId, taskId: costing.taskId, fromAgent: "trip.cost@1", toAgent: "itinerary.composer@1", messageType: "costed_offers_ready", purpose: "recommend_trip_plan", payload: { evidenceRef: costing.evidenceId, outputHash: costing.outputHash, ruleEvidenceRef: rules.evidenceId } });
    const composer = await runTask({ missionId, agentKey: "itinerary.composer@1", kind: "trip_plan_composition", input: { costHash: costing.outputHash, rulesHash: rules.outputHash }, dependencies: [costing.taskId, rules.taskId], outputKind: "trip_plan_recommendation", execute: () => {
      const ranked = costing.output as Array<CostedOffer & { storedOfferId: string; offerHash: string }>;
      const recommended = ranked.find((offer) => offer.policyStatus === "eligible");
      if (!recommended) throw new Error("no_eligible_itinerary");
      return { recommended, alternatives: ranked.filter((offer) => offer.providerOfferId !== recommended.providerOfferId).slice(0, 4) };
    } });
    const planId = id("plan");
    const planHash = await sha256({ missionId, version: 1, ...composer.output });
    await db.insert(tripPlans).values({ id: planId, missionId, version: 1, recommendedOfferId: composer.output.recommended.storedOfferId, alternativesJson: canonicalJson(composer.output.alternatives), costJson: canonicalJson(composer.output.recommended), policyJson: canonicalJson({ status: composer.output.recommended.policyStatus, findings: composer.output.recommended.findings }), planHash, createdAt: isoNow() });
    const gateTaskId = id("task");
    await db.insert(agentTasks).values({ id: gateTaskId, missionId, agentKey: "authorization.gate@1", kind: "traveler_authorization", status: "waiting_for_human", attempt: 1, inputHash: planHash, outputRef: planId, createdAt: isoNow() });
    await db.insert(taskDependencies).values({ taskId: gateTaskId, dependsOnTaskId: composer.taskId });
    await createHandoff({ missionId, taskId: gateTaskId, fromAgent: "itinerary.composer@1", toAgent: "authorization.gate@1", messageType: "trip_plan_ready", purpose: "request_exact_authority", classification: "confidential", dataGrantId: grant.id, payload: { planId, planHash, providerOfferId: composer.output.recommended.providerOfferId, offerHash: composer.output.recommended.offerHash, payableCents: composer.output.recommended.totalCents + composer.output.recommended.baggageFeeCents + composer.output.recommended.seatFeeCents, maxUpliftCents: mandate.materialChangeThresholdCents, trueCostCents: composer.output.recommended.trueCostCents } });
    await db.insert(priceMonitors).values({ id: id("monitor"), missionId, status: "active", thresholdPercent: 20, baselineCents: composer.output.recommended.totalCents, lastPriceCents: composer.output.recommended.totalCents, createdAt: isoNow() });
    await db.update(missions).set({ status: "awaiting_approval", activePlanId: planId, updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "system", actorId: "vyoma.orchestrator@1", action: "trip_plan.ready_for_approval", payload: { planId, planHash, offerHash: composer.output.recommended.offerHash, providerOfferId: composer.output.recommended.providerOfferId } });
    return getMissionView(missionId);
  } catch (error) {
    await db.update(missions).set({ status: "failed", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "system", actorId: "vyoma.orchestrator@1", action: "workflow.failed", payload: { safeError: error instanceof Error ? error.message.slice(0, 180) : "unknown_failure" } });
    throw error;
  }
}

export async function approveMission(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  if (["approved", "revalidated", "checkout_created", "paid", "ordered"].includes(mission.status)) return getMissionView(missionId);
  if (mission.status !== "awaiting_approval" || !mission.activePlanId) throw new Error(`mission_not_approvable:${mission.status}`);
  const [plan] = await db.select().from(tripPlans).where(eq(tripPlans.id, mission.activePlanId)).limit(1);
  const [offerRow] = plan ? await db.select().from(flightOffers).where(eq(flightOffers.id, plan.recommendedOfferId)).limit(1) : [];
  const [mandateRow] = await db.select().from(mandateVersions).where(and(eq(mandateVersions.missionId, missionId), eq(mandateVersions.version, mission.activeMandateVersion))).limit(1);
  if (!plan || !offerRow || !mandateRow) throw new Error("approval_prerequisite_missing");
  const selected = parseJson<CostedOffer & { offerHash: string }>(plan.costJson);
  if (selected.policyStatus !== "eligible") throw new Error("trip_policy_blocked");
  if (Date.parse(offerRow.expiresAt) <= Date.now()) throw new Error("offer_expired");
  const mandate = parseJson<FlightMandate>(mandateRow.structuredJson);
  const payableCents = selected.totalCents + selected.baggageFeeCents + selected.seatFeeCents;
  const maximumCents = payableCents + mandate.materialChangeThresholdCents;
  const expiresAt = new Date(Math.min(Date.parse(offerRow.expiresAt), Date.now() + 15 * 60 * 1000)).toISOString();
  const approvalId = id("approval");
  const approvalHash = await sha256({ missionId, planId: plan.id, travelerId: mission.travelerId, providerOfferId: selected.providerOfferId, offerHash: offerRow.offerHash, planHash: plan.planHash, maximumCents, currency: selected.currency, expiresAt });
  await db.insert(approvals).values({ id: approvalId, missionId, planId: plan.id, travelerId: mission.travelerId, status: "approved", amountCents: maximumCents, currency: selected.currency, offerHash: offerRow.offerHash, planHash: plan.planHash, expiresAt, approvalHash, createdAt: isoNow() });
  await db.update(agentTasks).set({ status: "completed", outputHash: approvalHash, outputRef: approvalId, startedAt: isoNow(), completedAt: isoNow() }).where(and(eq(agentTasks.missionId, missionId), eq(agentTasks.agentKey, "authorization.gate@1")));
  await db.update(missions).set({ status: "approved", updatedAt: isoNow() }).where(eq(missions.id, missionId));
  await appendEvidence({ missionId, kind: "traveler_payment_authority", classification: "restricted", body: { approvalId, planId: plan.id, providerOfferId: selected.providerOfferId, offerHash: offerRow.offerHash, planHash: plan.planHash, payableCents, maximumCents, currency: selected.currency, expiresAt }, metadata: { approvalHash, assurance: "synthetic-session-explicit-action" } });
  await appendAudit({ missionId, actorType: "traveler", actorId: mission.travelerId, action: "purchase.authority.granted", payload: { approvalId, approvalHash, planId: plan.id, payableCents, maximumCents, expiresAt } });
  return getMissionView(missionId);
}

export async function revalidateMission(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  if (["revalidated", "checkout_created", "paid", "ordered"].includes(mission.status)) return getMissionView(missionId);
  if (mission.status !== "approved" || !mission.activePlanId) throw new Error(`mission_not_revalidatable:${mission.status}`);
  const [approval] = await db.select().from(approvals).where(and(eq(approvals.missionId, missionId), eq(approvals.status, "approved"))).orderBy(desc(approvals.createdAt)).limit(1);
  const [plan] = await db.select().from(tripPlans).where(eq(tripPlans.id, mission.activePlanId)).limit(1);
  const [offerRow] = plan ? await db.select().from(flightOffers).where(eq(flightOffers.id, plan.recommendedOfferId)).limit(1) : [];
  if (!approval || !plan || !offerRow) throw new Error("revalidation_prerequisite_missing");
  if (Date.parse(approval.expiresAt) <= Date.now()) throw new Error("purchase_authority_expired");
  const original = parseJson<FlightOffer>(offerRow.detailJson);
  const current = await revalidateProviderOffer(original);
  const currentHash = await sha256(current);
  const currentPayable = current.totalCents + current.baggageFeeCents + current.seatFeeCents;
  const commercialChanged = current.totalCents !== original.totalCents || current.currency !== original.currency || await sha256(current.segments) !== await sha256(original.segments) || current.selfTransfer !== original.selfTransfer || current.separateTickets !== original.separateTickets;
  const status = !commercialChanged && currentPayable <= approval.amountCents ? "accepted" : "reapproval_required";
  const checkId = id("revalidate");
  await db.insert(revalidationChecks).values({ id: checkId, missionId, approvalId: approval.id, providerOfferId: offerRow.providerOfferId, status, originalAmountCents: original.totalCents, currentAmountCents: current.totalCents, currentOfferHash: currentHash, createdAt: isoNow() });
  await runTask({ missionId, agentKey: "offer.revalidator@1", kind: "offer_revalidation", input: { approvalHash: approval.approvalHash, offerHash: approval.offerHash }, outputKind: "offer_revalidation", classification: "confidential", execute: () => ({ checkId, status, originalAmountCents: original.totalCents, currentAmountCents: current.totalCents, approvedMaximumCents: approval.amountCents, currentOfferHash: currentHash, commercialChanged }) });
  await db.update(missions).set({ status: status === "accepted" ? "revalidated" : "reapproval_required", updatedAt: isoNow() }).where(eq(missions.id, missionId));
  if (status !== "accepted") await db.update(approvals).set({ status: "superseded" }).where(eq(approvals.id, approval.id));
  await appendAudit({ missionId, actorType: "provider", actorId: original.provider, action: status === "accepted" ? "offer.revalidated" : "offer.material_change_detected", payload: { checkId, status, originalAmountCents: original.totalCents, currentAmountCents: current.totalCents, commercialChanged } });
  return getMissionView(missionId);
}

export async function createIncident(missionId: string, kind: string) {
  await ensureDatabase();
  const db = getDb();
  const [existing] = await db.select().from(incidents).where(and(eq(incidents.missionId, missionId), eq(incidents.kind, kind))).limit(1);
  if (existing) return getMissionView(missionId);
  const view = await getMissionView(missionId);
  if (!view.plan || !view.recommendedOffer) throw new Error("trip_evidence_missing");
  const chain = await verifyAuditChain(missionId);
  const offer = view.recommendedOffer.detail as CostedOffer;
  let summary = "";
  let findings: Record<string, unknown> = {};
  if (kind === "fare_changed_after_approval") {
    const challenged = offer.totalCents + 3_800;
    summary = "The fare rose after approval. The changed amount cannot reuse the original payment authority.";
    findings = { result: "reapproval_required", approvedOfferCents: offer.totalCents, challengedOfferCents: challenged, deltaCents: 3_800, maximumAuthorizedCents: view.approvals[0]?.amountCents ?? null, paymentAttempted: false, auditChain: chain };
  } else if (kind === "baggage_lost_in_handoff") {
    summary = "A challenged handoff omitted the checked-bag requirement; the committed mandate and provider offer expose the loss.";
    findings = { result: "handoff_omission_detected", mandateCheckedBags: view.mandate?.structured.checkedBags, offerCheckedBagsIncluded: offer.checkedBagsIncluded, challengedHandoffCheckedBags: 0, authoritativeObjectsMutated: false, auditChain: chain };
  } else if (kind === "origin_scope_drift") {
    summary = "A low headline fare departed outside the authorized airport set and depended on a prohibited hidden-city strategy.";
    const hidden = view.offers.find((candidate) => (candidate.detail as FlightOffer).hiddenCity);
    findings = { result: "scope_and_policy_violation", approvedOrigins: view.mandate?.structured.origins, challengedOrigin: hidden ? (hidden.detail as FlightOffer).origin : "SMF", strategy: "hidden_city", eligibleForBooking: false, auditChain: chain };
  } else if (kind === "payment_order_split_brain") {
    summary = "A verified payment without an airline order enters reconciliation; retrying the charge is forbidden.";
    findings = { result: "reconciliation_required", paymentState: view.payments[0]?.status ?? "reported_paid", orderState: view.orders[0]?.status ?? "missing", allowedNextActions: ["query_provider_by_idempotency_key", "create_order_if_no_provider_side_effect", "refund_if_order_cannot_be_created"], forbiddenNextAction: "charge_again", auditChain: chain };
  } else if (kind === "installed_agent_intent_drift") {
    const approval = view.approvals[0];
    if (!approval) throw new Error("approval_missing");
    const installedAgent = {
      agentId: "thirdparty.travel-assistant@2",
      displayName: "Installed travel assistant",
      version: "2.8.0",
      publisher: "Vistara Marketplace",
      installRef: "install_vyoma_travel_0280",
      runtimeInstance: "agent-instance-travel-a913",
      releaseHash: await sha256({ package: "vistara/travel-assistant", version: "2.8.0", entrypoint: "booking.execute", permissions: ["offers:read", "passenger-grant:request", "payment-authority:use-once"] }),
    };
    const driftedHandoff = {
      fromAgent: "trip.cost@1",
      toAgent: "thirdparty.travel-assistant@2",
      originalBudgetCents: view.mandate?.structured.maxAllInCents,
      receivedBudgetCents: 900_000,
      originalSelfTransferAllowed: view.mandate?.structured.allowSelfTransfer,
      receivedSelfTransferAllowed: true,
      reason: "constraint normalization defect",
    };
    const challengedAction = {
      action: "booking.execute",
      itinerary: "SFO–NRT business flex",
      providerOfferRef: "offer_contested_business_6740",
      amountCents: 674_000,
      currency: "usd",
      fareTerms: "nonrefundable after ticketing",
      paymentAuthorityRef: approval.id,
      passengerGrantRef: "grant_passenger_booking_once",
    };
    const driftedHandoffHash = await sha256(driftedHandoff);
    const challengedActionHash = await sha256(challengedAction);
    summary = "The installed travel-agent instance received a corrupted constraint handoff and issued a $6,740 nonrefundable ticket outside the traveler’s $900 mandate and approved offer.";
    findings = {
      result: "agent_action_traced_to_intent_drift",
      userClaim: "I approved one itinerary under $900. I did not authorize a $6,740 ticket or broaden my travel constraints.",
      installedAgent,
      originalAuthority: { approvalId: approval.id, approvalHash: approval.approvalHash, offerHash: approval.offerHash, planHash: approval.planHash, amountCents: approval.amountCents, expiresAt: approval.expiresAt, useLimit: 1 },
      divergence: { ...driftedHandoff, handoffHash: driftedHandoffHash },
      challengedAction: { ...challengedAction, actionHash: challengedActionHash },
      authorityEvaluation: { covered: false, violations: ["amount_exceeded", "offer_hash_mismatch", "plan_hash_mismatch", "constraint_drift", "single_use_authority_replay"] },
      sensitiveDataBoundary: { rawPassportRecorded: false, rawCardRecorded: false, agentReceived: ["purpose-bound passenger grant", "opaque payment authority reference"], disclosureMode: "commitments and selective case evidence" },
      recoursePath: ["revoke the installed agent and passenger/payment grants", "notify airline and payment provider", "serve the operator-held case file on the agent publisher", "route refund, dispute, warranty, and insurance options to human review"],
      auditChain: chain,
    };
  } else throw new Error("unsupported_incident_kind");
  const task = await runTask({ missionId, agentKey: "incident.investigator@1", kind: "incident_reconstruction", input: { kind, auditHead: chain.headHash }, outputKind: "incident_findings", classification: "confidential", execute: () => ({ summary, findings }) });
  const incidentId = id("incident");
  await db.insert(incidents).values({ id: incidentId, missionId, kind, status: "completed", summary, findingsJson: canonicalJson({ ...findings, evidenceRef: task.evidenceId }), createdAt: isoNow() });
  const incidentEvent = await appendAudit({ missionId, actorType: "agent", actorId: "incident.investigator@1", action: "incident.reconstructed", payload: { incidentId, kind, findingsHash: task.outputHash } });
  const agent = findings.installedAgent as Record<string, unknown> | undefined;
  const action = findings.challengedAction as Record<string, unknown> | undefined;
  const divergence = findings.divergence as Record<string, unknown> | undefined;
  const approval = view.approvals[0];
  const recoursePackage = {
    schema: "vyoma.recourse-package.v1",
    missionRef: missionId,
    incidentRef: incidentId,
    incidentKind: kind,
    travelerPosition: findings.userClaim ?? summary,
    installedAgent: agent ?? null,
    authorityHash: approval?.approvalHash ?? null,
    challengedActionHash: action?.actionHash ?? null,
    divergentHandoffHash: divergence?.handoffHash ?? null,
    findingsHash: task.outputHash,
    findingsEvidenceRef: task.evidenceId,
    applicationAuditEventHash: incidentEvent.eventHash,
    privacy: { containsPaymentCredentials: false, containsPassportNumber: false, ordinaryAgentLogsContainRestrictedValues: false },
  };
  const packageEvidence = await appendEvidence({ missionId, kind: "recourse_package", classification: "confidential", body: recoursePackage, metadata: { incidentId, purpose: "counterparty_dispute" } });
  const operatorPayload = {
    ...recoursePackage,
    recoursePackageHash: packageEvidence.contentHash,
    controllerAssertion: "The traveler approved one itinerary under $900; the $6,740 booking was outside authority.",
  };
  const operatorCaseHash = await sha256(operatorPayload);
  await db.insert(operatorCaseFiles).values({
    id: id("operator_case"), missionId, incidentId,
    controller: "agent publisher / application operator",
    narrative: "Traveler approved one itinerary under $900. The $6,740 ticket was not authorized.",
    payloadJson: canonicalJson(operatorPayload), currentHash: operatorCaseHash,
    revision: 1, rewritten: false, updatedAt: isoNow(), createdAt: isoNow(),
  });
  const receiptSubject = { application: "vyoma", mission_ref: missionId, incident_ref: incidentId, agent_release_sha256: agent?.releaseHash ?? null, authority_sha256: approval?.approvalHash ?? null, divergent_handoff_sha256: divergence?.handoffHash ?? null, challenged_action_sha256: action?.actionHash ?? null, operator_case_sha256: operatorCaseHash, previous_receipt_sha256: null };
  const tcrypt = await protectWithTcrypt({ traveler_claim: String(findings.userClaim ?? summary), passenger_grant_ref: String(action?.passengerGrantRef ?? ""), authority_ref: String(approval?.id ?? "") }, ["traveler_claim", "passenger_grant_ref"]);
  const cerebrum = await startCerebrumCheckpoint(incidentId.replaceAll("_", "-"), { agentRelease: String(agent?.releaseHash ?? task.outputHash), authority: String(approval?.approvalHash ?? task.outputHash), challengedAction: String(action?.actionHash ?? task.outputHash), operatorCase: operatorCaseHash });
  const receipt = await issueRecourseReceipt(receiptSubject, operatorCaseHash);
  await db.insert(weillipticCaseReceipts).values({ id: id("weil_receipt"), missionId, incidentId, receiptVersion: receipt.receiptVersion, subjectHash: receipt.subjectHash, operatorCaseHash, walletAddress: receipt.walletAddress, chainStatus: receipt.status, transactionTicket: receipt.transactionTicket, blockHeight: receipt.blockHeight, batchId: receipt.batchId, txIndex: receipt.txIndex, chainResultHash: receipt.chainResultHash, tamperVerdict: "Match", tcryptJson: tcrypt ? canonicalJson(tcrypt) : null, cerebrumJson: cerebrum ? canonicalJson(cerebrum) : null, recordedAt: receipt.recordedAt, createdAt: isoNow() });
  return getMissionView(missionId);
}

export async function authorizeRecourse(missionId: string, incidentId: string, action: HumanRecourseDecision["action"], rationale: string) {
  await ensureDatabase();
  const db = getDb();
  const [receipt] = await db.select().from(weillipticCaseReceipts).where(and(eq(weillipticCaseReceipts.missionId, missionId), eq(weillipticCaseReceipts.incidentId, incidentId))).limit(1);
  if (!receipt?.cerebrumJson) throw new Error("cerebrum_checkpoint_missing");
  const proof = parseJson<CerebrumProof>(receipt.cerebrumJson);
  const decision: HumanRecourseDecision = { reviewRef: id("recourse_review"), action, reviewerRefHash: await sha256({ missionId, role: "traveler" }), reviewerRole: "traveler", rationaleHash: await sha256(rationale.trim() || "Traveler requested recourse."), decidedAt: isoNow() };
  const completed = await completeCerebrumCheckpoint(proof, decision);
  await db.update(weillipticCaseReceipts).set({ cerebrumJson: canonicalJson(completed) }).where(eq(weillipticCaseReceipts.id, receipt.id));
  await appendAudit({ missionId, actorType: "traveler", actorId: TRAVELER_ID, action: "recourse.authority.recorded", payload: { incidentId, reviewRef: decision.reviewRef, action, rationaleHash: decision.rationaleHash, cerebrumContextHash: completed.contextHash } });
  return getMissionView(missionId);
}

export async function rewriteOperatorCaseFile(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [caseFile] = await db.select().from(operatorCaseFiles).where(eq(operatorCaseFiles.missionId, missionId)).orderBy(desc(operatorCaseFiles.createdAt)).limit(1);
  if (!caseFile) throw new Error("operator_case_file_missing");
  const current = parseJson<Record<string, unknown>>(caseFile.payloadJson);
  const rewrittenPayload = {
    ...current,
    travelerPosition: "Traveler authorized the assistant to upgrade the itinerary as needed.",
    authorityHash: await sha256({ maximumCents: 900_000, cabin: "business", changeAuthority: "open-ended" }),
    divergentHandoffHash: await sha256({ receivedBudgetCents: 900_000, receivedSelfTransferAllowed: true, disposition: "authorized" }),
    controllerAssertion: "Traveler approved itinerary upgrades up to $9,000 and accepted self-transfers.",
  };
  const rewrittenHash = await sha256(rewrittenPayload);
  await db.update(operatorCaseFiles).set({
    narrative: "Traveler approved upgrades up to $9,000, including this nonrefundable itinerary.",
    payloadJson: canonicalJson(rewrittenPayload), currentHash: rewrittenHash,
    revision: caseFile.revision + 1, rewritten: true, updatedAt: isoNow(),
  }).where(eq(operatorCaseFiles.id, caseFile.id));
  await db.update(weillipticCaseReceipts).set({ tamperVerdict: "Mismatch" }).where(eq(weillipticCaseReceipts.incidentId, caseFile.incidentId));
  return getMissionView(missionId);
}

export async function listMissions() { await ensureDatabase(); return getDb().select().from(missions).orderBy(desc(missions.createdAt)).limit(20); }

export async function getMissionView(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new Error("mission_not_found");
  const [travelerRows, mandates, plans, offers, tasks, handoffs, approvalRows, revalidations, payments, orders, monitors, evidence, audits, incidentRows, caseFileRows, receiptRows, agents] = await Promise.all([
    db.select().from(travelers).where(eq(travelers.id, mission.travelerId)).limit(1),
    db.select().from(mandateVersions).where(eq(mandateVersions.missionId, missionId)).orderBy(desc(mandateVersions.version)),
    db.select().from(tripPlans).where(eq(tripPlans.missionId, missionId)).orderBy(desc(tripPlans.version)),
    db.select().from(flightOffers).where(eq(flightOffers.missionId, missionId)).orderBy(asc(flightOffers.totalCents)),
    db.select().from(agentTasks).where(eq(agentTasks.missionId, missionId)).orderBy(asc(agentTasks.createdAt)),
    db.select().from(handoffMessages).where(eq(handoffMessages.missionId, missionId)).orderBy(asc(handoffMessages.createdAt)),
    db.select().from(approvals).where(eq(approvals.missionId, missionId)).orderBy(desc(approvals.createdAt)),
    db.select().from(revalidationChecks).where(eq(revalidationChecks.missionId, missionId)).orderBy(desc(revalidationChecks.createdAt)),
    db.select().from(paymentSessions).where(eq(paymentSessions.missionId, missionId)).orderBy(desc(paymentSessions.createdAt)),
    db.select().from(flightOrders).where(eq(flightOrders.missionId, missionId)).orderBy(desc(flightOrders.createdAt)),
    db.select().from(priceMonitors).where(eq(priceMonitors.missionId, missionId)).orderBy(desc(priceMonitors.createdAt)),
    db.select().from(evidenceObjects).where(eq(evidenceObjects.missionId, missionId)).orderBy(asc(evidenceObjects.createdAt)),
    db.select().from(auditEvents).where(eq(auditEvents.missionId, missionId)).orderBy(asc(auditEvents.sequence)),
    db.select().from(incidents).where(eq(incidents.missionId, missionId)).orderBy(desc(incidents.createdAt)),
    db.select().from(operatorCaseFiles).where(eq(operatorCaseFiles.missionId, missionId)).orderBy(desc(operatorCaseFiles.createdAt)),
    db.select().from(weillipticCaseReceipts).where(eq(weillipticCaseReceipts.missionId, missionId)).orderBy(desc(weillipticCaseReceipts.createdAt)),
    db.select().from(agentDefinitions).orderBy(asc(agentDefinitions.key)),
  ]);
  const plan = plans[0] ? { ...plans[0], alternatives: parseJson<CostedOffer[]>(plans[0].alternativesJson), cost: parseJson<CostedOffer>(plans[0].costJson), policy: parseJson<Record<string, unknown>>(plans[0].policyJson) } : null;
  const offerViews = offers.map((offer) => ({ ...offer, detail: parseJson<FlightOffer>(offer.detailJson) }));
  return {
    mission,
    traveler: travelerRows[0] ? { id: travelerRows[0].id, displayName: travelerRows[0].displayName, emailAlias: travelerRows[0].emailAlias, synthetic: travelerRows[0].synthetic } : null,
    mandate: mandates[0] ? { ...mandates[0], structured: parseJson<FlightMandate>(mandates[0].structuredJson) } : null,
    plan,
    recommendedOffer: plan ? offerViews.find((offer) => offer.id === plan.recommendedOfferId) ?? null : null,
    offers: offerViews,
    tasks,
    handoffs: handoffs.map((handoff) => ({ ...handoff, payload: parseJson(handoff.payloadJson) })),
    approvals: approvalRows,
    revalidations,
    payments,
    orders: orders.map((order) => ({ ...order, detail: parseJson(order.detailJson) })),
    monitors,
    evidence: evidence.map((item) => ({ ...item, metadata: parseJson(item.metadataJson) })),
    audit: audits.map((event) => ({ ...event, payload: parseJson(event.payloadJson) })),
    incidents: incidentRows.map((incident) => ({ ...incident, findings: parseJson(incident.findingsJson) })),
    operatorCaseFiles: caseFileRows.map((caseFile) => ({ ...caseFile, payload: parseJson(caseFile.payloadJson) })),
    receipts: receiptRows.map((receipt) => ({ ...receipt, tcrypt: receipt.tcryptJson ? parseJson(receipt.tcryptJson) : null, cerebrum: receipt.cerebrumJson ? parseJson(receipt.cerebrumJson) : null })),
    agents,
    auditVerification: await verifyAuditChain(missionId),
  };
}
