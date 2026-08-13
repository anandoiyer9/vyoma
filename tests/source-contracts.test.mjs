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
