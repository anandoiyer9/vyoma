const DEFAULT_SENTINEL_URL = "https://sentinel.weilliptic.ai";
const REQUEST_CATEGORY = "ClusterManagement";

async function postRest(sentinelUrl, requestType, params) {
  let failure;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`${sentinelUrl.replace(/\/$/, "")}/rest`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          request_id: crypto.randomUUID(),
          category: REQUEST_CATEGORY,
          request_type: requestType,
          params,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const body = await response.json();
      if (!response.ok || body.status !== "ok") throw new Error(`sentinel_${requestType}_failed`);
      return body.result;
    } catch (error) {
      failure = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw failure;
}

function contractPodCounter(contractId) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let buffer = 0;
  const output = [];
  for (const character of contractId.toUpperCase().replaceAll("=", "")) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("contract_id_invalid");
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >>> bits) & 255);
    }
  }
  if (output.length !== 36) throw new Error("contract_id_invalid");
  return new DataView(Uint8Array.from(output).buffer).getInt32(0, false);
}

async function podForContract(contractId, sentinelUrl) {
  const result = await postRest(sentinelUrl, "GetPodInfo", {});
  const counter = contractPodCounter(contractId);
  const pod = result.podDetails?.find((candidate) => candidate.counter === counter);
  if (!pod?.podId) throw new Error("contract_pod_not_found");
  return pod.podId;
}

function parseEnvelope(transaction) {
  const rawMethodArgs = transaction.method_details?.[1];
  const methodArgs = typeof rawMethodArgs === "string" ? JSON.parse(rawMethodArgs) : rawMethodArgs;
  const args = typeof methodArgs?.args === "string" ? JSON.parse(methodArgs.args) : methodArgs?.args;
  if (!args?.log) throw new Error("auditor_log_missing");
  return typeof args.log === "string" ? JSON.parse(args.log) : args.log;
}

export async function resolvePublicReceipt({
  receipt,
  auditorContractId,
  sentinelUrl = DEFAULT_SENTINEL_URL,
  transactionId,
}) {
  const podId = await podForContract(auditorContractId, sentinelUrl);
  const filters = transactionId
    ? { TRANSACTION_ID: transactionId }
    : { FROM_ADDR: receipt.walletAddress, CONTRACT_ADDR: auditorContractId };
  const result = await postRest(sentinelUrl, "ListTransactions", {
    page_number: 1,
    page_size: transactionId ? 1 : 100,
    filters,
    weilpod_name: podId,
  });
  const transactions = result.transactions ?? [];
  const transaction = transactionId
    ? transactions[0]
    : transactions.find((candidate) => (
      candidate.from_addr === receipt.walletAddress
      && candidate.contract_address === auditorContractId
      && candidate.method_details?.[0] === "audit"
      && Number(candidate.transaction_result?.block_height) === Number(receipt.blockHeight)
      && candidate.transaction_result?.batch_id === receipt.batchId
    ));
  if (!transaction) throw new Error("public_receipt_transaction_not_found");
  return {
    source: `${sentinelUrl.replace(/\/$/, "")}/rest`,
    podId,
    transaction,
    envelope: parseEnvelope(transaction),
  };
}
