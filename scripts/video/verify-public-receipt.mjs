#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import path from "node:path";
import { resolvePublicReceipt } from "./public-receipt-client.mjs";

function option(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const metadataPath = path.resolve(option("--metadata") ?? "outputs/videos/vyoma-live-proof-2026-09-02/proof-metadata.json");
const expected = option("--expect") ?? "match";
const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
const response = await fetch(`${metadata.baseUrl.replace(/\/$/, "")}/api/missions/${metadata.missionId}`);
if (!response.ok) throw new Error(`mission_read_failed_${response.status}`);
const mission = await response.json();
const receipt = mission.receipts.find((item) => item.incidentId === metadata.incidentId);
const caseFile = mission.operatorCaseFiles.find((item) => item.incidentId === metadata.incidentId);
if (!receipt || !caseFile) throw new Error("receipt_or_case_missing");

const publicProof = await resolvePublicReceipt({
  receipt,
  auditorContractId: metadata.auditorContractId,
  sentinelUrl: metadata.sentinelUrl,
  transactionId: metadata.explorerTransactionId,
});
const transaction = publicProof.transaction;
const envelope = publicProof.envelope;
const committedCaseHash = envelope.subject?.operator_case_sha256;
const currentCaseHash = caseFile.currentHash;
const verdict = committedCaseHash === currentCaseHash ? "match" : "mismatch";

if (transaction.txn_id !== metadata.explorerTransactionId) throw new Error("transaction_id_changed");
if (transaction.transaction_result?.status !== "Finalized") throw new Error("transaction_not_finalized");
if (Number(transaction.transaction_result?.block_height) !== Number(receipt.blockHeight)) throw new Error("block_mismatch");
if (transaction.transaction_result?.batch_id !== receipt.batchId) throw new Error("batch_mismatch");
if (envelope.subject_hash !== receipt.subjectHash) throw new Error("subject_commitment_mismatch");
if (committedCaseHash !== receipt.operatorCaseHash) throw new Error("receipt_case_commitment_mismatch");
if (verdict !== expected) throw new Error(`unexpected_verdict_${verdict}`);

const green = "\u001b[32m";
const red = "\u001b[31m";
const cyan = "\u001b[36m";
const bold = "\u001b[1m";
const reset = "\u001b[0m";
const label = (name, value) => console.log(`${cyan}${name.padEnd(18)}${reset}${value}`);

console.log(`${bold}WEILLIPTIC PUBLIC RECEIPT VERIFICATION${reset}`);
console.log("────────────────────────────────────────────────────────────────────────────");
label("Application", metadata.application);
label("Live source", publicProof.source);
label("Transaction ID", transaction.txn_id);
label("Status", `${green}FINALIZED${reset}`);
label("Block / batch", `${transaction.transaction_result.block_height} / ${transaction.transaction_result.batch_id}`);
label("Contract / action", `${transaction.contract_name} / ${transaction.method_details?.[0]}`);
label("Wallet", transaction.from_addr);
label("Subject", envelope.subject_hash);
label("Receipt case", committedCaseHash);
label("Current case", currentCaseHash);
console.log("────────────────────────────────────────────────────────────────────────────");
if (verdict === "match") {
  console.log(`${green}${bold}VERDICT  MATCH${reset} — the provider record agrees with the finalized receipt.`);
} else {
  console.log(`${red}${bold}VERDICT  MISMATCH${reset} — the provider record changed; the receipt did not.`);
}
