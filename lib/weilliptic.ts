import { secp256k1 } from "@noble/curves/secp256k1.js";
import { canonicalJson, sha256 } from "./crypto";
import { runtimeEnv } from "./runtime-env";

const DEFAULT_SENTINEL_URL = "https://sentinel.weilliptic.ai";
const DEFAULT_TCRYPT_CONTRACT_ID = "aaaaaayu6vicbqephwgh3or7mflnhj44tl3dzyrot32lt5da7fpsyyach4";
const DEFAULT_CEREBRUM_CONTRACT_ID = "aaaaaa3kgqxr273qckfuyu25vyuznfeisf7ps44fq5otvrvbjggku23iry";
const DEFAULT_CEREBRUM_NAMESPACE = "vyoma-recourse-v3";
const RECEIPT_VERSION = "vyoma-agent-recourse-receipt@3.0.0";

type AccountExport = { type: "account"; account: { secret_key: string; public_key: string; account_address: string; orgs?: Array<{ org: string }>; active_org?: number } };
export type ChainResult = { status: string; block_height: number; batch_id: string; tx_idx: number; txn_result: string; creation_time: string };
export type ChainEvidence = { status: "Finalized"; blockHeight: number; batchId: string; txIndex: number; transactionTicket: string; resultHash: string; recordedAt: string };
export type ReceiptResult = { receiptVersion: string; subjectHash: string; operatorCaseHash: string; walletAddress: string; status: string; transactionTicket: string; blockHeight: number; batchId: string; txIndex: number; chainResultHash: string; recordedAt: string };
export type TcryptProof = { status: "verified"; protectedPayload: Record<string, unknown>; plaintextHash: string; protectedHash: string; fields: Array<{ field: string; token: string; referenceHash: string; roundtripVerified: true }> };
export type CerebrumTransition = { operation: "run" | "get_context" | "attach_context" | "resume"; status: "Pending" | "Done" | "Attached"; checkpoint: string; chain: ChainEvidence };
export type CerebrumProof = { status: "Pending" | "Done"; checkpoint: string; flowId: string; namespace: string; contractId: string; contextHash: string; transitions: CerebrumTransition[] };
export type CerebrumCommitments = { agentRelease: string; authority: string; challengedAction: string; operatorCase: string };
export type HumanRecourseDecision = { reviewRef: string; action: "void_ticket" | "seek_refund" | "dispute_charge" | "escalate"; reviewerRefHash: string; reviewerRole: string; rationaleHash: string; decidedAt: string };

function bytes(value: string) { if (!/^[0-9a-f]+$/i.test(value) || value.length % 2) throw new Error("weilliptic_account_export_invalid"); return Uint8Array.from(value.match(/.{2}/g) ?? [], (item) => Number.parseInt(item, 16)); }
const hex = (value: Uint8Array) => Array.from(value, (item) => item.toString(16).padStart(2, "0")).join("");
const digestBytes = async (value: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", value.slice().buffer as ArrayBuffer));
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
  const signature = hex(secp256k1.sign(new TextEncoder().encode(signing), secret)); const counter = podCounter(contractAddress); const ticketBytes = new Uint8Array(36); new DataView(ticketBytes.buffer).setUint32(0, counter, false); ticketBytes.set(await digestBytes(bytes(signature)), 4);
  const transaction = { transaction: { is_xpod: false, txn_header: { nonce, public_key: publicKey, from_addr: exported.account.account_address, to_addr: exported.account.account_address, signature, weilpod_counter: counter, creation_time: Date.now() }, verifier: { type: "DefaultVerifier" }, user_txn: userTxn } };
  const form = new FormData(); form.append("transaction", new Blob([await gzip(JSON.stringify(transaction))], { type: "application/octet-stream" }), "transaction_data");
  const base = (runtimeEnv().WEILLIPTIC_SENTINEL_URL ?? DEFAULT_SENTINEL_URL).replace(/\/$/, ""); const response = await fetch(`${base}/contracts/execute_smartcontract`, { method: "POST", headers: nonBlocking ? { "x-non-blocking": "true" } : undefined, body: form }); const raw = await response.text();
  if (!response.ok && !(nonBlocking && response.status === 417)) throw new Error(`weilliptic_execution_failed_${response.status}`);
  return { result: response.ok && raw ? JSON.parse(raw) as Partial<ChainResult> : {}, ticket: hex(ticketBytes) };
}

function unwrap(raw?: string): unknown { if (!raw) throw new Error("weilliptic_contract_result_missing"); let value: unknown = JSON.parse(raw); for (let depth = 0; depth < 4; depth += 1) { if (value && typeof value === "object" && "Err" in value) throw new Error("weilliptic_contract_application_error"); if (value && typeof value === "object" && "Ok" in value) { value = (value as { Ok: unknown }).Ok; continue; } if (typeof value === "string") { try { value = JSON.parse(value); continue; } catch { return value; } } return value; } return value; }

function requireFinalized(result: Partial<ChainResult>, operation: string, mutation: boolean) {
  if (result.status !== "Finalized" || !result.txn_result) throw new Error(`weilliptic_${operation}_not_finalized`);
  if (mutation && (Number(result.block_height) <= 0 || !result.batch_id)) throw new Error(`weilliptic_${operation}_chain_evidence_missing`);
}

async function chainEvidence(result: Partial<ChainResult>, ticket: string, mutation: boolean): Promise<ChainEvidence> {
  requireFinalized(result, "operation", mutation);
  return { status: "Finalized", blockHeight: Number(result.block_height ?? 0), batchId: result.batch_id ?? "", txIndex: Number(result.tx_idx ?? 0), transactionTicket: ticket, resultHash: await sha256(result.txn_result), recordedAt: result.creation_time || new Date().toISOString() };
}

export async function issueRecourseReceipt(subject: Record<string, unknown>, operatorCaseHash: string): Promise<ReceiptResult> {
  const exported = accountExport(); if (!exported) throw new Error("weilliptic_not_configured"); const contract = runtimeEnv().WEILLIPTIC_AUDITOR_CONTRACT_ID || await resolveService(runtimeEnv().WEILLIPTIC_AUDITOR_SERVICE_NAME ?? "auditor");
  const subjectHash = await sha256(subject); const envelope = { receipt_version: RECEIPT_VERSION, subject_hash: subjectHash, subject, contains_payment_credentials: false, truth_scope: "Commits agent identity, authority, handoffs, action and case hashes; does not determine fault or remedy." };
  const org = exported.account.orgs?.[exported.account.active_org ?? 0]?.org ?? null; const { result, ticket } = await execute(contract, "audit", { log: canonicalJson(envelope), org }, false, false); requireFinalized(result, "auditor_receipt", true);
  return { receiptVersion: RECEIPT_VERSION, subjectHash, operatorCaseHash, walletAddress: exported.account.account_address, status: "Finalized", transactionTicket: ticket, blockHeight: Number(result.block_height), batchId: result.batch_id ?? "", txIndex: Number(result.tx_idx ?? 0), chainResultHash: await sha256({ ticket, result }), recordedAt: result.creation_time || new Date().toISOString() };
}

export async function protectWithTcrypt(payload: Record<string, string>, protectedFields: string[]): Promise<TcryptProof> {
  const contract = runtimeEnv().WEILLIPTIC_TCRYPT_CONTRACT_ID ?? DEFAULT_TCRYPT_CONTRACT_ID; const protectedPayload: Record<string, unknown> = { ...payload }; const fields: TcryptProof["fields"] = [];
  for (const field of protectedFields) { const plaintext = payload[field]; if (!plaintext) continue; const masked = await execute(contract, "mask", { text: plaintext }, true, false); requireFinalized(masked.result, "tcrypt_mask", false); const token = unwrap(masked.result.txn_result) as { tokenized_string?: string; cipher_key?: string; persist_id?: string; path?: string }; const location = Number(token.persist_id?.split("_").at(-1)); if (!token.tokenized_string || !token.cipher_key || !token.persist_id || !token.path || !Number.isFinite(location)) throw new Error("weilliptic_tcrypt_mask_result_invalid"); const unmasked = await execute(contract, "unmask", { hash: token.cipher_key, location }, true, false); requireFinalized(unmasked.result, "tcrypt_unmask", false); if (unwrap(unmasked.result.txn_result) !== plaintext) throw new Error("weilliptic_tcrypt_roundtrip_failed"); protectedPayload[field] = token.tokenized_string; fields.push({ field, token: token.tokenized_string, referenceHash: await sha256({ cipherKey: token.cipher_key, persistId: token.persist_id, path: token.path }), roundtripVerified: true }); }
  if (fields.length === 0) throw new Error("weilliptic_tcrypt_no_fields_selected");
  return { status: "verified", protectedPayload, plaintextHash: await sha256(payload), protectedHash: await sha256(protectedPayload), fields };
}

export async function startCerebrumCheckpoint(flowId: string, commitments: CerebrumCommitments): Promise<CerebrumProof> {
  const contract = runtimeEnv().WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID ?? DEFAULT_CEREBRUM_CONTRACT_ID; const namespace = runtimeEnv().WEILLIPTIC_CEREBRUM_NAMESPACE ?? DEFAULT_CEREBRUM_NAMESPACE;
  const executionContext = { step: "TravelCaseSnapshot", answers: [], prompt_plan: { prompts: {} }, model: "GPT_5POINT1", model_key: null, context: { case_ref: flowId, workflow_version: "vyoma-recourse@3.0.0", agent_release_sha256: commitments.agentRelease, authority_sha256: commitments.authority, challenged_action_sha256: commitments.challengedAction, operator_case_sha256: commitments.operatorCase, human_gate_ref: "traveler-remedy-review-required" } };
  const run = await execute(contract, "run", { namespace, flow_id: flowId, execution_context: executionContext }, true, false); requireFinalized(run.result, "cerebrum_run", true); const decoded = unwrap(run.result.txn_result) as [string, { step?: string; context?: Record<string, string> }]; if (decoded?.[0] !== "Pending" || decoded?.[1]?.step !== "TravelerRemedyAuthority") throw new Error("weilliptic_cerebrum_checkpoint_failed");
  const persisted = await execute(contract, "get_context", { namespace, flow_id: flowId }, true, false); requireFinalized(persisted.result, "cerebrum_get_context", false); const persistedContext = unwrap(persisted.result.txn_result) as { step?: string; context?: Record<string, string> }; if (persistedContext.step !== "TravelerRemedyAuthority" || persistedContext.context?.operator_case_sha256 !== commitments.operatorCase || persistedContext.context?.challenged_action_sha256 !== commitments.challengedAction) throw new Error("weilliptic_cerebrum_persistence_failed");
  return { status: "Pending", checkpoint: "TravelerRemedyAuthority", flowId, namespace, contractId: contract, contextHash: await sha256(persistedContext), transitions: [{ operation: "run", status: "Pending", checkpoint: "TravelerRemedyAuthority", chain: await chainEvidence(run.result, run.ticket, true) }, { operation: "get_context", status: "Pending", checkpoint: "TravelerRemedyAuthority", chain: await chainEvidence(persisted.result, persisted.ticket, false) }] };
}

export async function completeCerebrumCheckpoint(proof: CerebrumProof, decision: HumanRecourseDecision): Promise<CerebrumProof> {
  if (proof.status !== "Pending") throw new Error("weilliptic_cerebrum_not_pending"); const contract = runtimeEnv().WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID ?? DEFAULT_CEREBRUM_CONTRACT_ID; const namespace = runtimeEnv().WEILLIPTIC_CEREBRUM_NAMESPACE ?? DEFAULT_CEREBRUM_NAMESPACE; if (proof.contractId !== contract || proof.namespace !== namespace) throw new Error("weilliptic_cerebrum_flow_binding_mismatch");
  const value = canonicalJson({ review_ref: decision.reviewRef, action: decision.action, reviewer_ref_sha256: decision.reviewerRefHash, reviewer_role: decision.reviewerRole, rationale_sha256: decision.rationaleHash, decided_at: decision.decidedAt });
  const attached = await execute(contract, "attach_context", { namespace, flow_id: proof.flowId, key: "human_recourse_decision", value }, true, false); requireFinalized(attached.result, "cerebrum_attach_context", true); unwrap(attached.result.txn_result);
  const resumed = await execute(contract, "resume", { namespace, flow_id: proof.flowId }, true, false); requireFinalized(resumed.result, "cerebrum_resume", true); const decoded = unwrap(resumed.result.txn_result) as [string, { step?: string | null }]; if (decoded?.[0] !== "Done" || decoded?.[1]?.step != null) throw new Error("weilliptic_cerebrum_resume_failed");
  return { ...proof, status: "Done", checkpoint: "ProviderResolution", contextHash: await sha256(decoded[1]), transitions: [...proof.transitions, { operation: "attach_context", status: "Attached", checkpoint: "TravelerRemedyAuthority", chain: await chainEvidence(attached.result, attached.ticket, true) }, { operation: "resume", status: "Done", checkpoint: "ProviderResolution", chain: await chainEvidence(resumed.result, resumed.ticket, true) }] };
}
