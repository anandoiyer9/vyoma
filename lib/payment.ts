import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { approvals, flightOffers, flightOrders, missions, paymentSessions, providerEvents, revalidationChecks, tripPlans } from "../db/schema";
import type { CostedOffer, FlightOffer, RuntimeStatus } from "./contracts";
import { parseJson } from "./contracts";
import { id, isoNow, sha256 } from "./crypto";
import { ensureDatabase } from "./bootstrap";
import { appendAudit, appendEvidence } from "./ledger";
import { createDuffelOrder } from "./provider";
import { runtimeEnv } from "./runtime-env";
import { readPassengerProfile } from "./vault";
import { revalidateMission } from "./workflow";
import { weillipticConfigured } from "./weilliptic";

export class PaymentError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = "PaymentError"; }
}

export async function runtimeStatus(): Promise<RuntimeStatus> {
  const env = runtimeEnv();
  try {
    await ensureDatabase();
    return { database: "ready", openai: env.OPENAI_API_KEY ? "configured" : "not_configured", duffel: env.DUFFEL_ACCESS_TOKEN ? "configured" : "not_configured", stripe: env.STRIPE_SECRET_KEY ? "configured" : "not_configured", ordering: env.VYOMA_ORDERING_ENABLED === "true" ? "enabled" : "disabled", weilliptic: weillipticConfigured() ? "configured" : "not_configured", model: env.OPENAI_MODEL || "gpt-5.6-sol" };
  } catch {
    return { database: "unavailable", openai: env.OPENAI_API_KEY ? "configured" : "not_configured", duffel: env.DUFFEL_ACCESS_TOKEN ? "configured" : "not_configured", stripe: env.STRIPE_SECRET_KEY ? "configured" : "not_configured", ordering: env.VYOMA_ORDERING_ENABLED === "true" ? "enabled" : "disabled", weilliptic: weillipticConfigured() ? "configured" : "not_configured", model: env.OPENAI_MODEL || "gpt-5.6-sol" };
  }
}

export async function createCheckout(missionId: string) {
  await ensureDatabase();
  const db = getDb();
  let [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!mission) throw new PaymentError("mission_not_found", "Mission not found");
  if (mission.status === "approved") {
    await revalidateMission(missionId);
    [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  }
  if (mission.status === "checkout_created") {
    const [existing] = await db.select().from(paymentSessions).where(and(eq(paymentSessions.missionId, missionId), eq(paymentSessions.status, "open"))).limit(1);
    if (existing) return existing;
  }
  if (mission.status !== "revalidated" || !mission.activePlanId) throw new PaymentError("purchase_authority_invalid", `Checkout requires an accepted revalidation; mission is ${mission.status}`);
  const [approval] = await db.select().from(approvals).where(and(eq(approvals.missionId, missionId), eq(approvals.status, "approved"))).orderBy(desc(approvals.createdAt)).limit(1);
  const [check] = await db.select().from(revalidationChecks).where(and(eq(revalidationChecks.missionId, missionId), eq(revalidationChecks.status, "accepted"))).orderBy(desc(revalidationChecks.createdAt)).limit(1);
  const [plan] = await db.select().from(tripPlans).where(eq(tripPlans.id, mission.activePlanId)).limit(1);
  const [offerRow] = plan ? await db.select().from(flightOffers).where(eq(flightOffers.id, plan.recommendedOfferId)).limit(1) : [];
  if (!approval || !check || !plan || !offerRow) throw new PaymentError("purchase_authority_invalid", "Checkout prerequisites are incomplete");
  if (Date.parse(approval.expiresAt) <= Date.now()) throw new PaymentError("purchase_authority_expired", "Purchase authority has expired");
  const selected = parseJson<CostedOffer>(plan.costJson);
  const payableCents = check.currentAmountCents + selected.baggageFeeCents + selected.seatFeeCents;
  if (payableCents > approval.amountCents || approval.offerHash !== offerRow.offerHash || approval.planHash !== plan.planHash) throw new PaymentError("purchase_authority_mismatch", "The current charge exceeds or differs from approved authority");
  const env = runtimeEnv();
  if (!env.STRIPE_SECRET_KEY) {
    await appendAudit({ missionId, actorType: "provider", actorId: "stripe", action: "checkout.blocked", payload: { reason: "stripe_not_configured", stripeContacted: false } });
    throw new PaymentError("stripe_not_configured", "Stripe test credentials are not configured. Vyoma will not fabricate a completed payment or airline booking.");
  }
  const offer = parseJson<FlightOffer>(offerRow.detailJson);
  if (offer.provider === "duffel" && env.VYOMA_ORDERING_ENABLED !== "true") throw new PaymentError("ordering_disabled", "Live airline ordering must be enabled before accepting payment for a live offer");
  const origin = (env.VYOMA_PUBLIC_ORIGIN || "http://localhost:3000").replace(/\/$/, "");
  const params = new URLSearchParams({
    mode: "payment",
    client_reference_id: missionId,
    success_url: `${origin}/?mission=${encodeURIComponent(missionId)}&payment=return`,
    cancel_url: `${origin}/?mission=${encodeURIComponent(missionId)}&payment=cancelled`,
    "metadata[vyoma_mission_id]": missionId,
    "metadata[vyoma_approval_id]": approval.id,
    "metadata[vyoma_plan_hash]": plan.planHash,
    "payment_intent_data[metadata][vyoma_mission_id]": missionId,
    "payment_intent_data[metadata][vyoma_approval_id]": approval.id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": selected.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(payableCents),
    "line_items[0][price_data][product_data][name]": `${offer.origin} to ${offer.destination} round trip`,
    "line_items[0][price_data][product_data][description]": `${offer.airline} · ${offer.fareBrand} · ${offer.providerOfferId}`,
  });
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `vyoma-checkout-${approval.id}` }, body: params });
  const body = await response.json() as Record<string, unknown>;
  if (!response.ok || typeof body.id !== "string" || typeof body.url !== "string") throw new PaymentError("stripe_checkout_failed", `Stripe returned HTTP ${response.status}`);
  const [session] = await db.insert(paymentSessions).values({ id: id("payment"), missionId, approvalId: approval.id, provider: "stripe-checkout", externalId: body.id, status: "open", amountCents: payableCents, currency: selected.currency, checkoutUrl: body.url, authorityHash: approval.approvalHash, createdAt: isoNow(), updatedAt: isoNow() }).returning();
  await db.update(missions).set({ status: "checkout_created", updatedAt: isoNow() }).where(eq(missions.id, missionId));
  await appendEvidence({ missionId, kind: "stripe_checkout_session", classification: "restricted", body: { stripeSessionId: body.id, approvalId: approval.id, amountCents: payableCents, currency: selected.currency, providerOfferId: offer.providerOfferId }, metadata: { paymentSessionId: session.id, authorityHash: approval.approvalHash } });
  await appendAudit({ missionId, actorType: "provider", actorId: "stripe", action: "checkout.session.created", payload: { paymentSessionId: session.id, externalId: body.id, amountCents: payableCents, approvalId: approval.id } });
  return session;
}

function parseSignature(header: string) { const values = header.split(",").map((part) => part.trim().split("=", 2)); return { timestamp: values.find(([key]) => key === "t")?.[1], signatures: values.filter(([key]) => key === "v1").map(([, value]) => value) }; }
function equalHex(a: string, b: string) { if (a.length !== b.length) return false; let mismatch = 0; for (let index = 0; index < a.length; index += 1) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index); return mismatch === 0; }
async function hmac(secret: string, payload: string) { const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); const value = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)); return Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, "0")).join(""); }

export async function verifyStripeWebhook(rawBody: string, header: string) {
  const secret = runtimeEnv().STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new PaymentError("stripe_webhook_not_configured", "Stripe webhook verification is not configured");
  const { timestamp, signatures } = parseSignature(header);
  if (!timestamp || signatures.length === 0) throw new PaymentError("stripe_signature_invalid", "Stripe signature header is malformed");
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) throw new PaymentError("stripe_signature_stale", "Stripe webhook timestamp is outside tolerance");
  const expected = await hmac(secret, `${timestamp}.${rawBody}`);
  if (!signatures.some((candidate) => equalHex(candidate, expected))) throw new PaymentError("stripe_signature_invalid", "Stripe signature does not verify");
}

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };
export async function ingestStripeWebhook(rawBody: string, signature: string) {
  await ensureDatabase();
  await verifyStripeWebhook(rawBody, signature);
  const event = JSON.parse(rawBody) as StripeEvent;
  if (!event.id || !event.type || !event.data?.object) throw new PaymentError("stripe_event_invalid", "Stripe event shape is invalid");
  const db = getDb();
  const [existing] = await db.select().from(providerEvents).where(eq(providerEvents.providerEventId, event.id)).limit(1);
  if (existing) return { duplicate: true, status: existing.status };
  const payloadHash = await sha256(rawBody);
  await db.insert(providerEvents).values({ providerEventId: event.id, provider: "stripe", eventType: event.type, payloadHash, status: "received" });
  const object = event.data.object;
  const metadata = object.metadata && typeof object.metadata === "object" ? object.metadata as Record<string, unknown> : {};
  const missionId = typeof metadata.vyoma_mission_id === "string" ? metadata.vyoma_mission_id : typeof object.client_reference_id === "string" ? object.client_reference_id : null;
  if (!missionId) { await db.update(providerEvents).set({ status: "ignored", processedAt: isoNow() }).where(eq(providerEvents.providerEventId, event.id)); return { duplicate: false, status: "ignored" }; }
  if (event.type === "checkout.session.completed") {
    const externalId = typeof object.id === "string" ? object.id : "";
    const [session] = await db.select().from(paymentSessions).where(and(eq(paymentSessions.missionId, missionId), eq(paymentSessions.externalId, externalId))).limit(1);
    if (!session) throw new PaymentError("payment_session_not_found", "Stripe event does not match a Vyoma payment session");
    await db.update(paymentSessions).set({ status: "paid", updatedAt: isoNow() }).where(eq(paymentSessions.id, session.id));
    await db.update(missions).set({ status: "paid", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "provider", actorId: "stripe", action: "payment.confirmed_by_webhook", payload: { eventId: event.id, paymentSessionId: session.id, payloadHash } });
    const [priorOrder] = await db.select().from(flightOrders).where(eq(flightOrders.missionId, missionId)).limit(1);
    if (!priorOrder) await createOrderAfterPayment(missionId, session.amountCents);
  }
  await db.update(providerEvents).set({ status: "processed", processedAt: isoNow() }).where(eq(providerEvents.providerEventId, event.id));
  return { duplicate: false, status: "processed", missionId };
}

async function createOrderAfterPayment(missionId: string, paidAmountCents: number) {
  const db = getDb();
  const [mission] = await db.select().from(missions).where(eq(missions.id, missionId)).limit(1);
  const [plan] = mission?.activePlanId ? await db.select().from(tripPlans).where(eq(tripPlans.id, mission.activePlanId)).limit(1) : [];
  const [offerRow] = plan ? await db.select().from(flightOffers).where(eq(flightOffers.id, plan.recommendedOfferId)).limit(1) : [];
  if (!mission || !plan || !offerRow) throw new PaymentError("order_prerequisite_missing", "Paid mission is missing its approved offer");
  const offer = parseJson<FlightOffer>(offerRow.detailJson);
  if (offer.provider === "vyoma-sandbox") {
    await db.insert(flightOrders).values({ id: id("order"), missionId, provider: "vyoma-sandbox", providerOrderId: null, status: "sandbox_confirmed", bookingReference: "SANDBOX — NOT A TICKET", totalCents: paidAmountCents, currency: offer.currency, detailJson: JSON.stringify({ synthetic: true, providerOfferId: offer.providerOfferId }), createdAt: isoNow(), updatedAt: isoNow() });
    await db.update(missions).set({ status: "ordered", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "provider", actorId: "vyoma-sandbox", action: "sandbox.order.confirmed", payload: { providerOfferId: offer.providerOfferId, realTicketIssued: false } });
    return;
  }
  try {
    const passenger = await readPassengerProfile(mission.travelerId);
    const providerOrder = await createDuffelOrder(offer, [passenger]);
    await db.insert(flightOrders).values({ id: id("order"), missionId, provider: "duffel", providerOrderId: providerOrder.id ?? null, status: "booked", bookingReference: providerOrder.booking_reference ?? null, totalCents: paidAmountCents, currency: offer.currency, detailJson: JSON.stringify({ liveMode: providerOrder.live_mode, providerOfferId: offer.providerOfferId }), createdAt: isoNow(), updatedAt: isoNow() });
    await db.update(missions).set({ status: "ordered", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "provider", actorId: "duffel", action: "flight.order.created", payload: { providerOrderId: providerOrder.id, bookingReference: providerOrder.booking_reference } });
  } catch (error) {
    await db.insert(flightOrders).values({ id: id("order"), missionId, provider: "duffel", status: "reconciliation_required", bookingReference: null, totalCents: paidAmountCents, currency: offer.currency, detailJson: JSON.stringify({ safeError: error instanceof Error ? error.message.slice(0, 180) : "unknown", chargeAgainAllowed: false }), createdAt: isoNow(), updatedAt: isoNow() });
    await db.update(missions).set({ status: "payment_order_reconciliation", updatedAt: isoNow() }).where(eq(missions.id, missionId));
    await appendAudit({ missionId, actorType: "system", actorId: "order.steward@1", action: "payment_order.reconciliation_required", payload: { chargeAgainAllowed: false, errorCode: error instanceof Error ? error.message.split(":", 1)[0] : "unknown" } });
  }
}
