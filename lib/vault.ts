import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { travelers } from "../db/schema";
import { canonicalJson } from "./crypto";
import { runtimeEnv } from "./runtime-env";
import type { ProviderPassenger } from "./provider";

export type PassengerProfile = ProviderPassenger & { synthetic: boolean };

function decodeKey(value: string) {
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("pii_encryption_key_invalid");
  return bytes;
}

async function encryptionKey() {
  const value = runtimeEnv().PII_ENCRYPTION_KEY;
  if (!value) throw new Error("pii_encryption_not_configured");
  return crypto.subtle.importKey("raw", decodeKey(value), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function storePassengerProfile(travelerId: string, profile: PassengerProfile) {
  const bucket = runtimeEnv().EVIDENCE;
  if (!bucket) throw new Error("evidence_bucket_unavailable");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(), new TextEncoder().encode(canonicalJson(profile)));
  const key = `vault/${travelerId}.enc`;
  await bucket.put(key, new Uint8Array(encrypted), { customMetadata: { classification: "restricted", algorithm: "AES-256-GCM", iv: btoa(String.fromCharCode(...iv)) } });
  await getDb().update(travelers).set({ passengerRef: `r2://EVIDENCE/${key}`, synthetic: profile.synthetic }).where(eq(travelers.id, travelerId));
  return { travelerId, passengerRef: `r2://EVIDENCE/${key}`, synthetic: profile.synthetic };
}

export async function readPassengerProfile(travelerId: string): Promise<PassengerProfile> {
  const [traveler] = await getDb().select().from(travelers).where(eq(travelers.id, travelerId)).limit(1);
  if (!traveler) throw new Error("traveler_not_found");
  if (traveler.synthetic) throw new Error("synthetic_passenger_not_bookable");
  const key = traveler.passengerRef.replace("r2://EVIDENCE/", "");
  const object = await runtimeEnv().EVIDENCE?.get(key);
  if (!object) throw new Error("passenger_profile_missing");
  const ivValue = object.customMetadata?.iv;
  if (!ivValue) throw new Error("passenger_profile_iv_missing");
  const iv = Uint8Array.from(atob(ivValue), (character) => character.charCodeAt(0));
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await encryptionKey(), await object.arrayBuffer());
  return JSON.parse(new TextDecoder().decode(plaintext)) as PassengerProfile;
}
