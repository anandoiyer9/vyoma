const base = process.env.VYOMA_LIVE_TEST_URL ?? "http://localhost:3000";

async function call(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const body = await response.json();
  if (!response.ok) {
    const code = body?.error?.code ?? body?.error ?? "request_failed";
    throw new Error(`${path}:${response.status}:${code}`);
  }
  return body;
}

const postJson = (path, body) => call(path, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

async function main() {
  let view = await postJson("/api/missions", {
    intent: "Find a safe Tokyo itinerary within the approved budget.",
    template: "tokyo",
  });
  const missionId = view.mission.id;
  view = await call(`/api/missions/${missionId}/run`, { method: "POST" });
  view = await call(`/api/missions/${missionId}/approve`, { method: "POST" });
  view = await postJson(`/api/missions/${missionId}/incidents`, {
    kind: "installed_agent_intent_drift",
  });
  const incident = view.incidents.find((item) => item.kind === "installed_agent_intent_drift");
  const receipt = view.receipts.find((item) => item.incidentId === incident?.id);
  if (!receipt || receipt.chainStatus !== "Finalized" || receipt.blockHeight <= 0 || !receipt.batchId) {
    throw new Error("auditor_receipt_not_finalized");
  }
  if (receipt.tcrypt?.status !== "verified" || receipt.tcrypt.fields.length !== 2 || !receipt.tcrypt.fields.every((field) => field.roundtripVerified)) {
    throw new Error("tcrypt_roundtrip_not_verified");
  }
  if (receipt.cerebrum?.status !== "Pending" || receipt.cerebrum.checkpoint !== "TravelerRemedyAuthority" || receipt.cerebrum.transitions.length !== 2) {
    throw new Error("cerebrum_checkpoint_not_persisted");
  }
  view = await postJson(`/api/missions/${missionId}/incidents/${incident.id}/recourse`, {
    action: "void_ticket",
    rationale: "Live verification of traveler remedy authority.",
  });
  const completed = view.receipts.find((item) => item.incidentId === incident.id);
  if (completed.cerebrum?.status !== "Done" || completed.cerebrum.checkpoint !== "ProviderResolution" || completed.cerebrum.transitions.length !== 4) {
    throw new Error("cerebrum_resume_not_completed");
  }
  const mutations = completed.cerebrum.transitions.filter((item) => item.operation !== "get_context");
  if (!mutations.every((item) => item.chain.status === "Finalized" && item.chain.blockHeight > 0 && item.chain.batchId)) {
    throw new Error("cerebrum_chain_evidence_incomplete");
  }
  view = await call(`/api/missions/${missionId}/incidents/rewrite`, { method: "POST" });
  const rewritten = view.receipts.find((item) => item.incidentId === incident.id);
  if (rewritten.tamperVerdict !== "Mismatch") throw new Error("receipt_mismatch_not_detected");
  console.log(JSON.stringify({
    app: "vyoma",
    auditor: { status: receipt.chainStatus, blockHeight: receipt.blockHeight },
    tcrypt: { exactRoundtrips: receipt.tcrypt.fields.length },
    cerebrum: { transition: "Pending->Done", mutationBlocks: mutations.map((item) => item.chain.blockHeight) },
    tamperVerdict: rewritten.tamperVerdict,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "weilliptic_live_test_failed");
  process.exit(1);
});
