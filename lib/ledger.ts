import { desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { auditEvents, evidenceObjects } from "../db/schema";
import { canonicalJson, id, isoNow, sha256 } from "./crypto";
import { runtimeEnv } from "./runtime-env";

export async function appendAudit(args: { missionId: string; actorType: string; actorId: string; action: string; payload: unknown }) {
  const db = getDb();
  const [previous] = await db.select().from(auditEvents).where(eq(auditEvents.missionId, args.missionId)).orderBy(desc(auditEvents.sequence)).limit(1);
  const sequence = (previous?.sequence ?? 0) + 1;
  const previousHash = previous?.eventHash ?? null;
  const payloadJson = canonicalJson(args.payload);
  const eventHash = await sha256({ missionId: args.missionId, sequence, actorType: args.actorType, actorId: args.actorId, action: args.action, payload: JSON.parse(payloadJson), previousHash });
  const [event] = await db.insert(auditEvents).values({ missionId: args.missionId, sequence, actorType: args.actorType, actorId: args.actorId, action: args.action, payloadJson, previousHash, eventHash, createdAt: isoNow() }).returning();
  return event;
}

export async function appendEvidence(args: { missionId: string; kind: string; classification: string; body: unknown; metadata?: Record<string, unknown> }) {
  const db = getDb();
  const [previous] = await db.select().from(evidenceObjects).where(eq(evidenceObjects.missionId, args.missionId)).orderBy(desc(evidenceObjects.createdAt)).limit(1);
  const evidenceId = id("evd");
  const content = canonicalJson(args.body);
  const contentHash = await sha256(content);
  const key = `missions/${args.missionId}/${evidenceId}.json`;
  const bucket = runtimeEnv().EVIDENCE;
  let contentRef = `hash-only:${contentHash}`;
  if (bucket) {
    await bucket.put(key, content, { httpMetadata: { contentType: "application/json" }, customMetadata: { missionId: args.missionId, classification: args.classification, contentHash } });
    contentRef = `r2://EVIDENCE/${key}`;
  }
  const [evidence] = await db.insert(evidenceObjects).values({ id: evidenceId, missionId: args.missionId, kind: args.kind, classification: args.classification, contentRef, contentHash, metadataJson: canonicalJson(args.metadata ?? {}), previousHash: previous?.contentHash ?? null, createdAt: isoNow() }).returning();
  return evidence;
}

export async function verifyAuditChain(missionId: string) {
  const events = await getDb().select().from(auditEvents).where(eq(auditEvents.missionId, missionId)).orderBy(auditEvents.sequence);
  let previousHash: string | null = null;
  const failures: Array<{ sequence: number; reason: string }> = [];
  for (const event of events) {
    if (event.previousHash !== previousHash) failures.push({ sequence: event.sequence, reason: "previous_hash_mismatch" });
    const expected = await sha256({ missionId: event.missionId, sequence: event.sequence, actorType: event.actorType, actorId: event.actorId, action: event.action, payload: JSON.parse(event.payloadJson), previousHash: event.previousHash });
    if (expected !== event.eventHash) failures.push({ sequence: event.sequence, reason: "event_hash_mismatch" });
    previousHash = event.eventHash;
  }
  return { verified: failures.length === 0, eventCount: events.length, headHash: previousHash, failures };
}
