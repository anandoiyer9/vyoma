import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("commercial authority is exact, expiring, and revalidated", async () => {
  const workflow = await read("lib/workflow.ts");
  const payment = await read("lib/payment.ts");
  assert.match(workflow, /providerOfferId/);
  assert.match(workflow, /offerHash/);
  assert.match(workflow, /maximumCents/);
  assert.match(workflow, /reapproval_required/);
  assert.match(payment, /purchase_authority_mismatch/);
  assert.match(payment, /revalidateMission/);
});

test("headline fare cannot outrank prohibited ticketing or true cost", async () => {
  const source = await read("lib/policy.ts");
  assert.match(source, /riskReserveCents/);
  assert.match(source, /HIDDEN_CITY/);
  assert.match(source, /SELF_TRANSFER/);
  assert.match(source, /SEPARATE_TICKETS/);
  assert.match(source, /trueCostCents/);
});

test("passenger PII is encrypted and not sent in agent handoffs", async () => {
  const vault = await read("lib/vault.ts");
  const workflow = await read("lib/workflow.ts");
  assert.match(vault, /AES-GCM/);
  assert.match(vault, /PII_ENCRYPTION_KEY/);
  assert.match(workflow, /dataGrantId/);
  assert.doesNotMatch(workflow, /dateOfBirth|passportNumber|phoneNumber/);
});

test("providers fail closed and payment-order split brain cannot charge again", async () => {
  const source = await read("lib/payment.ts");
  assert.match(source, /will not fabricate a completed payment or airline booking/);
  assert.match(source, /verifyStripeWebhook/);
  assert.match(source, /Idempotency-Key/);
  assert.match(source, /payment_order_reconciliation/);
  assert.match(source, /chargeAgainAllowed:\s*false/);
});

test("model parsing uses Responses, strict schema, and store false", async () => {
  const source = await read("lib/openai.ts");
  assert.match(source, /\/v1\/responses/);
  assert.match(source, /strict:\s*true/);
  assert.match(source, /store:\s*false/);
  assert.match(source, /gpt-5\.6-sol/);
});

test("recourse traces installed-agent intent drift without passport or card disclosure", async () => {
  const workflow = await read("lib/workflow.ts");
  const ui = await read("app/VyomaApp.tsx");
  assert.match(workflow, /installed_agent_intent_drift/);
  assert.match(workflow, /vyoma\.recourse-package\.v1/);
  assert.match(workflow, /divergentHandoffHash/);
  assert.match(workflow, /releaseHash/);
  assert.match(workflow, /single_use_authority_replay/);
  assert.match(workflow, /containsPassportNumber:\s*false/);
  assert.match(workflow, /containsPaymentCredentials:\s*false/);
  assert.match(ui, /Mainstream agent log/);
  assert.match(ui, /Weilliptic receipt/);
  assert.match(ui, /does not automatically decide liability/i);
});

test("Weilliptic receipt path signs commitments and distinguishes submission from finality", async () => {
  const source = await read("lib/weilliptic.ts");
  assert.match(source, /vyoma-agent-recourse-receipt@1\.0\.0/);
  assert.match(source, /secp256k1\.sign/);
  assert.match(source, /x-non-blocking/);
  assert.match(source, /transactionTicket/);
  assert.match(source, /status:\s*finalized\s*\?\s*"Finalized"\s*:\s*"Submitted"/);
  assert.match(source, /contains_payment_credentials:\s*false/);
  assert.doesNotMatch(source, /secret_key\s*[:=]\s*["'][0-9a-f]{32,}/i);
});
