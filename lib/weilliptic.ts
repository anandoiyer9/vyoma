import { secp256k1 } from "@noble/curves/secp256k1.js";
import { canonicalJson, sha256 } from "./crypto";
import { runtimeEnv } from "./runtime-env";

const DEFAULT_SENTINEL_URL = "https://sentinel.weilliptic.ai";
const RECEIPT_VERSION = "vyoma-agent-recourse-receipt@1.0.0";
type AccountExport = { type: "account"; account: { secret_key: string; public_key: string; account_address: string; orgs?: Array<{ org: string; subgroup?: string }>; active_org?: number } };
type ChainResult = { status: string; block_height: number; batch_id: string; tx_idx: number; txn_result: string; creation_time: string };
export type WeillipticReceipt = { receiptVersion: string; subjectHash: string; walletAddress: string; status: string; transactionTicket: string; blockHeight: number; batchId: string; txIndex: number; chainResultHash: string; recordedAt: string };

function hexBytes(value: string) {
  if (!/^[0-9a-f]+$/i.test(value) || value.length % 2 !== 0) throw new Error("weilliptic_account_export_invalid");
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}
const hex = (value: Uint8Array) => Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");
async function digestBytes(value: Uint8Array) { return new Uint8Array(await crypto.subtle.digest("SHA-256", value)); }
async function digest(value: string) { return digestBytes(new TextEncoder().encode(value)); }
function decodeBase32(value: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0; let buffer = 0; const output: number[] = [];
  for (const character of value.toUpperCase().replaceAll("=", "")) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("weilliptic_contract_id_invalid");
    buffer = (buffer << 5) | index; bits += 5;
    if (bits >= 8) { bits -= 8; output.push((buffer >>> bits) & 0xff); }
  }
  return Uint8Array.from(output);
}
function podCounter(contractId: string) {
  const decoded = decodeBase32(contractId);
  if (decoded.length !== 36) throw new Error("weilliptic_contract_id_invalid");
  return new DataView(decoded.buffer, decoded.byteOffset, decoded.byteLength).getInt32(0, false);
}
async function gzip(value: string) {
  const stream = new Blob([value]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
function accountExport(): AccountExport | null {
  const raw = runtimeEnv().WEILLIPTIC_ACCOUNT_EXPORT;
  if (!raw) return null;
  const parsed = JSON.parse(raw) as AccountExport;
  if (parsed.type !== "account" || !parsed.account?.secret_key || !parsed.account?.account_address) throw new Error("weilliptic_account_export_invalid");
  return parsed;
}
export function weillipticConfigured() { try { return accountExport() !== null; } catch { return false; } }
async function resolveAuditor(sentinelUrl: string) {
  const response = await fetch(`${sentinelUrl}/get_applet_address`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ svc_name: runtimeEnv().WEILLIPTIC_AUDITOR_SERVICE_NAME ?? "auditor" }) });
  if (!response.ok) throw new Error("weilliptic_auditor_resolution_failed");
  const result = await response.json() as { Ok?: string };
  if (!result.Ok) throw new Error("weilliptic_auditor_resolution_failed");
  return result.Ok;
}
export async function issueRecourseReceipt(subject: Record<string, unknown>): Promise<WeillipticReceipt | null> {
  const exported = accountExport();
  if (!exported) return null;
  const sentinelUrl = (runtimeEnv().WEILLIPTIC_SENTINEL_URL ?? DEFAULT_SENTINEL_URL).replace(/\/$/, "");
  const contractAddress = await resolveAuditor(sentinelUrl);
  const secretKey = hexBytes(exported.account.secret_key);
  const publicKeyHex = hex(secp256k1.getPublicKey(secretKey, false));
  const compressedPublicKeyHex = hex(secp256k1.getPublicKey(secretKey, true));
  const exportedPublicKey = exported.account.public_key?.toLowerCase();
  if (exportedPublicKey && exportedPublicKey !== publicKeyHex.toLowerCase() && exportedPublicKey !== compressedPublicKeyHex.toLowerCase()) throw new Error("weilliptic_account_export_key_mismatch");
  const subjectHash = await sha256(subject);
  const receiptEnvelope = { receipt_version: RECEIPT_VERSION, subject_hash: subjectHash, subject, contains_payment_credentials: false, truth_scope: "Commits the identities, authority, handoffs, action, and evidence hashes supplied by the application; it does not by itself decide fault or legal liability." };
  const activeOrg = exported.account.orgs?.[exported.account.active_org ?? 0]?.org ?? null;
  const methodArgs = JSON.stringify({ log: canonicalJson(receiptEnvelope), org: activeOrg });
  const nonce = Date.now();
  const userTxn = { type: "SmartContractExecutor", contract_address: contractAddress, contract_method: "audit", contract_input_bytes: methodArgs, should_hide_args: false };
  const signingPayload = canonicalJson({ from_addr: exported.account.account_address, nonce, to_addr: exported.account.account_address, user_txn: userTxn });
  const signature = secp256k1.sign(await digest(signingPayload), secretKey).toHex();
  const counter = podCounter(contractAddress);
  const ticketBytes = new Uint8Array(36);
  new DataView(ticketBytes.buffer).setUint32(0, counter, false);
  ticketBytes.set(await digestBytes(hexBytes(signature)), 4);
  const transactionTicket = hex(ticketBytes);
  const transaction = { transaction: { is_xpod: false, txn_header: { nonce, public_key: publicKeyHex, from_addr: exported.account.account_address, to_addr: exported.account.account_address, signature, weilpod_counter: counter, creation_time: Date.now() }, verifier: { type: "DefaultVerifier" }, user_txn: userTxn } };
  const form = new FormData();
  form.append("transaction", new Blob([await gzip(JSON.stringify(transaction))], { type: "application/octet-stream" }), "transaction_data");
  const response = await fetch(`${sentinelUrl}/contracts/execute_smartcontract`, { method: "POST", headers: { "x-non-blocking": "true" }, body: form });
  const responseText = await response.text();
  const timedOutAfterSubmission = response.status === 417;
  if (!response.ok && !timedOutAfterSubmission) throw new Error(`weilliptic_receipt_submission_failed_${response.status}`);
  const result = response.ok && responseText ? JSON.parse(responseText) as Partial<ChainResult> : {};
  const finalized = result.status === "Finalized" && Number(result.block_height) > 0 && Boolean(result.batch_id);
  return { receiptVersion: RECEIPT_VERSION, subjectHash, walletAddress: exported.account.account_address, status: finalized ? "Finalized" : "Submitted", transactionTicket, blockHeight: Number(result.block_height ?? 0), batchId: result.batch_id ?? "", txIndex: Number(result.tx_idx ?? 0), chainResultHash: await sha256({ transactionTicket, result }), recordedAt: result.creation_time || new Date().toISOString() };
}
