import { secp256k1 } from "@noble/curves/secp256k1.js";
import { canonicalJson, sha256 } from "./crypto";
import { runtimeEnv } from "./runtime-env";

const DEFAULT_SENTINEL_URL = "https://sentinel.weilliptic.ai";
const RECEIPT_VERSION = "vyoma-agent-recourse-receipt@2.0.0";

type AccountExport = { type: "account"; account: { secret_key: string; public_key: string; account_address: string; orgs?: Array<{ org: string }>; active_org?: number } };
export type ChainResult = { status: string; block_height: number; batch_id: string; tx_idx: number; txn_result: string; creation_time: string };
export type ReceiptResult = { receiptVersion: string; subjectHash: string; operatorCaseHash: string; walletAddress: string; status: string; transactionTicket: string; blockHeight: number; batchId: string; txIndex: number; chainResultHash: string; recordedAt: string };
export type TcryptProof = { status: "verified"; protectedPayload: Record<string, unknown>; plaintextHash: string; protectedHash: string; fields: Array<{ field: string; token: string; referenceHash: string; roundtripVerified: true }> };
export type CerebrumProof = { status: "Pending" | "Done" | "Failed"; checkpoint: string; flowId: string; chain: ChainResult };

function bytes(value: string) { if (!/^[0-9a-f]+$/i.test(value) || value.length % 2) throw new Error("weilliptic_account_export_invalid"); return Uint8Array.from(value.match(/.{2}/g) ?? [], (item) => Number.parseInt(item, 16)); }
const hex = (value: Uint8Array) => Array.from(value, (item) => item.toString(16).padStart(2, "0")).join("");
const digestBytes = async (value: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", value));
const digest = async (value: string) => digestBytes(new TextEncoder().encode(value));
function decodeBase32(value: string) { const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, buffer = 0; const output: number[] = []; for (const character of value.toUpperCase().replaceAll("=", "")) { const index = alphabet.indexOf(character); if (index < 0) throw new Error("weilliptic_contract_id_invalid"); buffer = (buffer << 5) | index; bits += 5; if (bits >= 8) { bits -= 8; output.push((buffer >>> bits) & 255); } } return Uint8Array.from(output); }
function podCounter(contractId: string) { const decoded = decodeBase32(contractId); if (decoded.length !== 36) throw new Error("weilliptic_contract_id_invalid"); return new DataView(decoded.buffer, decoded.byteOffset, decoded.byteLength).getInt32(0, false); }
async function gzip(value: string) { const stream = new Blob([value]).stream().pipeThrough(new CompressionStream("gzip")); return new Uint8Array(await new Response(stream).arrayBuffer()); }
function accountExport(): AccountExport | null { const raw = runtimeEnv().WEILLIPTIC_ACCOUNT_EXPORT; if (!raw) return null; const parsed = JSON.parse(raw) as AccountExport; if (parsed.type !== "account" || !parsed.account?.secret_key || !parsed.account?.account_address) throw new Error("weilliptic_account_export_invalid"); return parsed; }
export function weillipticConfigured() { try { return accountExport() !== null; } catch { return false; } }
async function resolveService(name: string) { const base = (runtimeEnv().WEILLIPTIC_SENTINEL_URL ?? DEFAULT_SENTINEL_URL).replace(/\/$/, ""); const response = await fetch(`${base}/get_applet_address`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ svc_name: name }) }); const body = await response.json() as { Ok?: string }; if (!response.ok || !body.Ok) throw new Error(`weilliptic_${name}_resolution_failed`); return body.Ok; }

async function execute(contractAddress: string, method: string, args: Record<string, unknown>, hideArgs: boolean, nonBlocking: boolean): Promise<{ result: Partial<ChainResult>; ticket: string }> {
  const exported = accountExport(); if (!exported) throw new Error("weilliptic_not_configured");
  const secret = bytes(exported.account.secret_key); const publicKey = hex(secp256k1.getPublicKey(secret, false)); const compressed = hex(secp256k1.getPublicKey(secret, true));
  if (exported.account.public_key && ![publicKey, compressed].includes(exported.account.public_key.toLowerCase())) throw new Error("weilliptic_account_export_key_mismatch");
  const nonce = Date.now(); const userTxn = { type: "SmartContractExecutor", contract_address: contractAddress, contract_method: method, contract_input_bytes: JSON.stringify(args), should_hide_args: hideArgs };
  const signing = canonicalJson({ from_addr: exported.account.account_address, nonce, to_addr: exported.account.account_address, user_txn: userTxn });
  const signature = secp256k1.sign(await digest(signing), secret).toHex(); const counter = podCounter(contractAddress); const ticketBytes = new Uint8Array(36); new DataView(ticketBytes.buffer).setUint32(0, counter, false); ticketBytes.set(await digestBytes(bytes(signature)), 4);
  const transaction = { transaction: { is_xpod: false, txn_header: { nonce, public_key: publicKey, from_addr: exported.account.account_address, to_addr: exported.account.account_address, signature, weilpod_counter: counter, creation_time: Date.now() }, verifier: { type: "DefaultVerifier" }, user_txn: userTxn } };
  const form = new FormData(); form.append("transaction", new Blob([await gzip(JSON.stringify(transaction))], { type: "application/octet-stream" }), "transaction_data");
  const base = (runtimeEnv().WEILLIPTIC_SENTINEL_URL ?? DEFAULT_SENTINEL_URL).replace(/\/$/, ""); const response = await fetch(`${base}/contracts/execute_smartcontract`, { method: "POST", headers: nonBlocking ? { "x-non-blocking": "true" } : undefined, body: form }); const raw = await response.text();
  if (!response.ok && !(nonBlocking && response.status === 417)) throw new Error(`weilliptic_execution_failed_${response.status}`);
  return { result: response.ok && raw ? JSON.parse(raw) as Partial<ChainResult> : {}, ticket: hex(ticketBytes) };
}

function unwrap(raw?: string): unknown { if (!raw) return null; let value: unknown = JSON.parse(raw); if (value && typeof value === "object" && "Err" in value) throw new Error("weilliptic_contract_application_error"); if (value && typeof value === "object" && "Ok" in value) value = (value as { Ok: unknown }).Ok; if (typeof value === "string") { try { value = JSON.parse(value); } catch { return value; } } return value; }

export async function issueRecourseReceipt(subject: Record<string, unknown>, operatorCaseHash: string): Promise<ReceiptResult> {
  const exported = accountExport(); if (!exported) throw new Error("weilliptic_not_configured"); const contract = runtimeEnv().WEILLIPTIC_AUDITOR_CONTRACT_ID || await resolveService(runtimeEnv().WEILLIPTIC_AUDITOR_SERVICE_NAME ?? "auditor");
  const subjectHash = await sha256(subject); const envelope = { receipt_version: RECEIPT_VERSION, subject_hash: subjectHash, subject, contains_payment_credentials: false, truth_scope: "Commits agent identity, authority, handoffs, action and case hashes; does not determine fault or remedy." };
  const org = exported.account.orgs?.[exported.account.active_org ?? 0]?.org ?? null; const { result, ticket } = await execute(contract, "audit", { log: canonicalJson(envelope), org }, false, true); const finalized = result.status === "Finalized" && Number(result.block_height) > 0 && Boolean(result.batch_id);
  return { receiptVersion: RECEIPT_VERSION, subjectHash, operatorCaseHash, walletAddress: exported.account.account_address, status: finalized ? "Finalized" : "Submitted", transactionTicket: ticket, blockHeight: Number(result.block_height ?? 0), batchId: result.batch_id ?? "", txIndex: Number(result.tx_idx ?? 0), chainResultHash: await sha256({ ticket, result }), recordedAt: result.creation_time || new Date().toISOString() };
}

export async function protectWithTcrypt(payload: Record<string, string>, protectedFields: string[]): Promise<TcryptProof | null> {
  const contract = runtimeEnv().WEILLIPTIC_TCRYPT_CONTRACT_ID; if (!contract) return null; const protectedPayload: Record<string, unknown> = { ...payload }; const fields: TcryptProof["fields"] = [];
  for (const field of protectedFields) { const plaintext = payload[field]; if (!plaintext) continue; const masked = await execute(contract, "mask", { text: plaintext }, true, false); const token = unwrap(masked.result.txn_result) as { tokenized_string: string; cipher_key: string; persist_id: string; path: string }; const location = Number(token.persist_id.split("_").at(-1)); const unmasked = await execute(contract, "unmask", { hash: token.cipher_key, location }, true, false); if (unwrap(unmasked.result.txn_result) !== plaintext || masked.result.status !== "Finalized" || unmasked.result.status !== "Finalized") throw new Error("weilliptic_tcrypt_roundtrip_failed"); protectedPayload[field] = token.tokenized_string; fields.push({ field, token: token.tokenized_string, referenceHash: await sha256({ cipherKey: token.cipher_key, persistId: token.persist_id, path: token.path }), roundtripVerified: true }); }
  return { status: "verified", protectedPayload, plaintextHash: await sha256(payload), protectedHash: await sha256(protectedPayload), fields };
}

export async function startCerebrumCheckpoint(flowId: string, commitments: Record<string, string>): Promise<CerebrumProof | null> {
  const contract = runtimeEnv().WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID; if (!contract) return null; const namespace = runtimeEnv().WEILLIPTIC_CEREBRUM_NAMESPACE ?? "vyoma-recourse-v1";
  const executionContext = { step: "DisputeSnapshot", answers: [], prompt_plan: { prompts: {} }, model: "GPT_5POINT1", model_key: null, context: { case_ref: flowId, workflow_version: "vyoma-recourse@2.0.0", recommendation_sha256: commitments.action, evidence_manifest_sha256: commitments.case, human_gate_ref: "human-recourse-review-required" } };
  const chain = await execute(contract, "run", { namespace, flow_id: flowId, execution_context: executionContext }, true, false); const decoded = unwrap(chain.result.txn_result) as [string, { step?: string }]; const status = decoded?.[0] === "Pending" ? "Pending" : decoded?.[0] === "Done" ? "Done" : "Failed"; return { status, checkpoint: decoded?.[1]?.step ?? "HumanResolutionAuthority", flowId, chain: chain.result as ChainResult };
}

