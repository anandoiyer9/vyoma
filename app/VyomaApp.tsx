"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_TRIP_INTENT, money } from "@/lib/contracts";

type Status = { database: string; openai: string; duffel: string; stripe: string; ordering: string; weilliptic: string; model: string };
type OperatorCaseFile = { incidentId: string; controller: string; narrative: string; currentHash: string; revision: number; rewritten: boolean; updatedAt: string; payload: Record<string, unknown> };
type Receipt = { incidentId: string; subjectHash: string; operatorCaseHash: string; chainStatus: string; transactionTicket: string; blockHeight: number; batchId: string; tamperVerdict: string; tcrypt?: { status: string; plaintextHash: string; protectedHash: string; fields: Array<{ field: string; token: string; roundtripVerified: boolean }> } | null; cerebrum?: { status: string; checkpoint: string; flowId: string } | null };
type RecourseFinding = {
  userClaim?: string;
  installedAgent?: { displayName?: string; version?: string; publisher?: string; runtimeInstance?: string; releaseHash?: string };
  originalAuthority?: { approvalHash?: string; offerHash?: string; planHash?: string; amountCents?: number; expiresAt?: string; useLimit?: number };
  divergence?: { originalBudgetCents?: number; receivedBudgetCents?: number; originalSelfTransferAllowed?: boolean; receivedSelfTransferAllowed?: boolean; reason?: string; handoffHash?: string };
  challengedAction?: { itinerary?: string; amountCents?: number; fareTerms?: string; actionHash?: string };
  authorityEvaluation?: { covered?: boolean; violations?: string[] };
  sensitiveDataBoundary?: { rawPassportRecorded?: boolean; rawCardRecorded?: boolean; agentReceived?: string[]; disclosureMode?: string };
  recoursePath?: string[];
};
type Finding = { code: string; status: "pass" | "warn" | "fail"; message: string };
type Segment = { origin: string; destination: string; departingAt: string; arrivingAt: string; marketingCarrier: string; operatingCarrier: string; flightNumber: string };
type CostedOffer = {
  storedOfferId?: string; offerHash?: string; provider: string; providerOfferId: string; liveMode: boolean; expiresAt: string;
  totalCents: number; currency: string; baggageFeeCents: number; seatFeeCents: number; groundCostCents: number; hotelCostCents: number;
  timeCostCents: number; riskReserveCents: number; allInCents: number; trueCostCents: number; origin: string; destination: string;
  airline: string; fareBrand: string; checkedBagsIncluded: number; refundable: boolean; changeable: boolean; changePenaltyCents: number | null;
  selfTransfer: boolean; separateTickets: boolean; hiddenCity: boolean; stopoverHours: number; durationMinutes: number; segments: Segment[];
  warnings: string[]; findings: Finding[]; policyStatus: "eligible" | "blocked"; score: number;
};
type OfferRow = { id: string; provider: string; providerOfferId: string; totalCents: number; offerHash: string; expiresAt: string; detail: CostedOffer };
type MissionView = {
  mission: { id: string; title: string; intentText: string; status: string; providerMode: string; createdAt: string };
  traveler: { id: string; displayName: string; emailAlias: string; synthetic: boolean } | null;
  mandate: { mandateHash: string; structured: { origins: string[]; destination: string; outboundStart: string; outboundEnd: string; returnStart: string; returnEnd: string; maxAllInCents: number; checkedBags: number; allowSelfTransfer: boolean; allowSeparateTickets: boolean; materialChangeThresholdCents: number } } | null;
  plan: { id: string; planHash: string; cost: CostedOffer; alternatives: CostedOffer[]; policy: Record<string, unknown> } | null;
  recommendedOffer: OfferRow | null;
  offers: OfferRow[];
  tasks: Array<{ id: string; agentKey: string; kind: string; status: string; inputHash: string; outputHash?: string; outputRef?: string; createdAt: string }>;
  handoffs: Array<{ id: string; fromAgent: string; toAgent: string; messageType: string; purpose: string; classification: string; payloadHash: string; createdAt: string }>;
  approvals: Array<{ id: string; status: string; amountCents: number; approvalHash: string; expiresAt: string }>;
  revalidations: Array<{ id: string; status: string; originalAmountCents: number; currentAmountCents: number; currentOfferHash: string; createdAt: string }>;
  payments: Array<{ id: string; status: string; amountCents: number; checkoutUrl?: string }>;
  orders: Array<{ id: string; status: string; provider: string; bookingReference?: string }>;
  monitors: Array<{ id: string; status: string; thresholdPercent: number; baselineCents: number }>;
  evidence: Array<{ id: string; kind: string; classification: string; contentHash: string; contentRef: string; createdAt: string }>;
  audit: Array<{ id: number; sequence: number; actorType: string; actorId: string; action: string; eventHash: string; createdAt: string }>;
  incidents: Array<{ id: string; kind: string; summary: string; findings: Record<string, unknown>; createdAt: string }>;
  operatorCaseFiles: OperatorCaseFile[];
  receipts: Receipt[];
  agents: Array<{ key: string; displayName: string; purpose: string; authority: string }>;
  auditVerification: { verified: boolean; eventCount: number; headHash: string | null; failures: unknown[] };
};
type Tab = "trip" | "agents" | "evidence" | "incidents";

const titleCase = (value: string) => value.replaceAll("_", " ").replaceAll(".", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const short = (value?: string | null, length = 11) => value ? `${value.slice(0, length)}…${value.slice(-5)}` : "—";
const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
const date = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const time = (value: string) => new Date(value).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json() as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? `Request failed (${response.status})`);
  return body;
}

function State({ value }: { value: string }) {
  const good = ["completed", "eligible", "approved", "accepted", "revalidated", "paid", "ordered", "ready"].includes(value);
  const warn = ["awaiting_approval", "waiting_for_human", "open", "warn", "disabled", "not_configured"].includes(value);
  return <span className={`state ${good ? "good" : warn ? "warn" : value === "blocked" || value === "failed" ? "bad" : ""}`}><i />{titleCase(value)}</span>;
}

function Mark({ kind = "good" }: { kind?: "good" | "warn" | "bad" }) { return <span className={`mark ${kind}`}>{kind === "good" ? "✓" : kind === "warn" ? "!" : "×"}</span>; }

export function VyomaApp() {
  const [runtime, setRuntime] = useState<Status | null>(null);
  const [mission, setMission] = useState<MissionView | null>(null);
  const [intent, setIntent] = useState(DEFAULT_TRIP_INTENT);
  const [tab, setTab] = useState<Tab>("trip");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMission = useCallback(async (missionId: string) => setMission(await request<MissionView>(`/api/missions/${missionId}`)), []);
  useEffect(() => { void (async () => {
    try {
      setRuntime(await request<Status>("/api/preflight"));
      const missionId = new URLSearchParams(window.location.search).get("mission");
      if (missionId) await loadMission(missionId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Vyoma could not initialize."); }
  })(); }, [loadMission]);

  async function act(name: string, operation: () => Promise<MissionView>) {
    setBusy(name); setNotice(null);
    try { const result = await operation(); setMission(result); return result; }
    catch (error) { setNotice(error instanceof Error ? error.message : "The operation could not be completed."); return null; }
    finally { setBusy(null); }
  }

  async function begin() {
    setBusy("begin"); setNotice(null);
    try {
      const created = await request<MissionView>("/api/missions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ intent, template: intent === DEFAULT_TRIP_INTENT ? "tokyo" : undefined }) });
      setMission(created); history.replaceState({}, "", `?mission=${created.mission.id}`);
      setMission(await request<MissionView>(`/api/missions/${created.mission.id}/run`, { method: "POST" }));
    } catch (error) { setNotice(error instanceof Error ? error.message : "The trip mission could not be started."); }
    finally { setBusy(null); }
  }

  const approve = () => mission && act("approve", () => request(`/api/missions/${mission.mission.id}/approve`, { method: "POST" }));
  const revalidate = () => mission && act("revalidate", () => request(`/api/missions/${mission.mission.id}/revalidate`, { method: "POST" }));
  async function checkout() {
    if (!mission) return;
    setBusy("checkout"); setNotice(null);
    try {
      const result = await request<{ checkoutUrl?: string }>(`/api/missions/${mission.mission.id}/checkout`, { method: "POST" });
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Checkout is unavailable."); }
    finally { setBusy(null); }
  }
  const investigate = (kind: string) => mission && act(kind, () => request(`/api/missions/${mission.mission.id}/incidents`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) }));
  const rewriteCaseFile = () => mission && act("rewrite_case_file", () => request(`/api/missions/${mission.mission.id}/incidents/rewrite`, { method: "POST" }));
  const authorizeRecourse = (incidentId: string) => mission && act("authorize_recourse", () => request(`/api/missions/${mission.mission.id}/incidents/${incidentId}/recourse`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "void_ticket", rationale: "I did not authorize the upgraded itinerary and want the ticket voided." }) }));
  const reset = () => { setMission(null); setTab("trip"); history.replaceState({}, "", "/"); };

  return <main className="shell">
    <header className="topbar">
      <button className="brand" onClick={reset} aria-label="Vyoma home"><span className="brand-mark">व्यो</span><span><b>VYOMA</b><small>flight intelligence</small></span></button>
      <nav aria-label="Product views">{(["trip", "agents", "evidence", "incidents"] as Tab[]).map((item) => <button key={item} disabled={!mission && item !== "trip"} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item === "agents" ? "Agent network" : item === "incidents" ? "Recourse" : titleCase(item)}{mission && item === "evidence" && <em>{mission.audit.length}</em>}</button>)}</nav>
      <div className="provider-status"><span><i className={runtime?.duffel === "configured" ? "on" : ""} />Duffel</span><span><i className={runtime?.stripe === "configured" ? "on" : ""} />Stripe</span><span><i className={runtime?.weilliptic === "configured" ? "on" : ""} />Weilliptic</span><button className="traveler-avatar" aria-label="Traveler profile">MT</button></div>
    </header>
    {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice(null)}>Dismiss</button></div>}
    {!mission ? <Landing intent={intent} setIntent={setIntent} begin={begin} busy={busy} runtime={runtime} /> : <>
      <section className="mission-bar"><div><span className="kicker">Active trip mission</span><h1>{mission.mission.title}</h1></div><div className="mission-bar-meta"><span>{mission.mandate?.structured.origins.join(" · ")} <b>→</b> {mission.mandate?.structured.destination}</span><span>{mission.tasks.filter((task) => task.status === "completed").length}/{mission.tasks.length} agents</span><span>{mission.handoffs.length} handoffs</span><State value={mission.mission.status} /></div></section>
      <div className="workspace">
        <aside className="sidebar">
          <section><span className="kicker">Traveler mandate</span><p className="quote">“{mission.mission.intentText}”</p></section>
          <section><span className="kicker">Non-negotiables</span><ul className="rules"><li><Mark /> One checked bag</li><li><Mark /> Protected connections</li><li><Mark /> No separate tickets</li><li><Mark /> No hidden-city routing</li><li><Mark /> Under {money(mission.mandate?.structured.maxAllInCents ?? 0)}</li></ul></section>
          <section className="privacy-box"><div><Mark /><span><b>Identity compartment</b><small>Protected profile · booking data withheld</small></span></div><code>{mission.traveler?.emailAlias}</code><p>Search agents receive passenger count—not passport, contact, or payment data.</p></section>
          <section className="chain-box"><span className="kicker">Application chain</span><div><Mark kind={mission.auditVerification.verified ? "good" : "bad"} /><b>{mission.auditVerification.verified ? "Internally consistent" : "Broken"}</b></div><code>{short(mission.auditVerification.headHash, 15)}</code><p>Operational chain; independent receipt verification appears in Recourse.</p></section>
          <button className="ghost-button" onClick={reset}>Start another trip</button>
        </aside>
        <div className="content">
          {tab === "trip" && <TripView mission={mission} busy={busy} approve={approve} revalidate={revalidate} checkout={checkout} />}
          {tab === "agents" && <AgentsView mission={mission} />}
          {tab === "evidence" && <EvidenceView mission={mission} />}
          {tab === "incidents" && <IncidentsView mission={mission} busy={busy} investigate={investigate} rewriteCaseFile={rewriteCaseFile} authorizeRecourse={authorizeRecourse} />}
        </div>
      </div>
    </>}
  </main>;
}

function Landing({ intent, setIntent, begin, busy, runtime }: { intent: string; setIntent: (value: string) => void; begin: () => void; busy: string | null; runtime: Status | null }) {
  return <div className="landing">
    <section className="hero">
      <div className="hero-copy"><span className="kicker amber">Accountable flight intelligence</span><h1>Every fare has<br /><i>a second price.</i></h1><p>Vyoma finds bookable flights across dates and airports, then exposes baggage, ground travel, connection risk, fare conditions, and the authority behind the purchase.</p><div className="hero-proof"><span><Mark /> Live offer contracts</span><span><Mark /> Exact authority</span><span><Mark /> Incident-ready evidence</span></div></div>
      <div className="route-visual" aria-hidden="true"><div className="globe-grid" /><span className="airport sfo"><b>SFO</b><small>San Francisco</small></span><span className="airport hnd"><b>HND</b><small>Tokyo</small></span><div className="route-arc"><i /></div><div className="fare-stamp"><small>Headline fare</small><b>$731</b><span>True trip cost</span><strong>$804</strong></div><div className="flight-label">NL 105 · Protected connection · 1 checked bag</div></div>
    </section>
    <section className="mission-composer"><div className="composer-top"><div><span className="kicker">Create a trip mandate</span><h2>Where should Vyoma take you?</h2></div><span className="mode-label">{runtime?.openai === "configured" && runtime?.duffel === "configured" ? "Live search configured" : "Tokyo evidence scenario ready"}</span></div><textarea value={intent} onChange={(event) => setIntent(event.target.value)} aria-label="Trip mandate" /><div className="composer-bottom"><div className="examples"><button onClick={() => setIntent(DEFAULT_TRIP_INTENT)}>SFO → Tokyo</button><span>Flexible airports</span><span>True-cost ranking</span><span>Human approval</span></div><button className="primary-button" onClick={begin} disabled={Boolean(busy)}>{busy === "begin" ? <><i className="spinner" />Coordinating agents</> : <>Plan this trip <b>↗</b></>}</button></div></section>
    <section className="principles"><article><b>01</b><h3>Search without shortcuts</h3><p>Authorized provider offers—not scraped pages or invented error fares.</p></article><article><b>02</b><h3>Price the whole journey</h3><p>Fare, bags, seats, ground travel, hotel, time, and connection exposure.</p></article><article><b>03</b><h3>Approve a boundary</h3><p>One offer, passenger party, currency, ceiling, expiry, and seller.</p></article><article><b>04</b><h3>Remember what happened</h3><p>Committed offers and handoffs survive after a transient fare disappears.</p></article></section>
  </div>;
}

function TripView({ mission, busy, approve, revalidate, checkout }: { mission: MissionView; busy: string | null; approve: () => void; revalidate: () => void; checkout: () => void }) {
  if (!mission.plan) return <div className="empty"><span>↗</span><h2>The mandate is ready</h2><p>Vyoma is waiting to search configured offer providers.</p></div>;
  const offer = mission.plan.cost;
  const approval = mission.approvals[0];
  const revalidation = mission.revalidations[0];
  const payable = offer.totalCents + offer.baggageFeeCents + offer.seatFeeCents;
  const alternatives = [offer, ...mission.plan.alternatives];
  return <div className="trip-view">
    <div className="section-head"><div><span className="kicker">Recommended itinerary</span><h2>The cheapest resilient trip</h2></div><div className="selection-note"><Mark /><span><b>{money(offer.allInCents)} cash trip cost</b><small>{money(offer.trueCostCents)} after time and risk</small></span></div></div>
    <article className="itinerary-card">
      <div className="itinerary-top"><div><span className="airline-code">{offer.airline.split(" ").map((word) => word[0]).join("").slice(0, 2)}</span><span><b>{offer.airline}</b><small>{offer.fareBrand} · {offer.provider === "vyoma-sandbox" ? "Versioned provider scenario" : "Duffel offer"}</small></span></div><div className="fare"><b>{money(offer.totalCents)}</b><small>airfare now</small></div></div>
      <div className="route-row"><div><b>{offer.origin}</b><span>{time(offer.segments[0]?.departingAt ?? "")}</span><small>{date(offer.segments[0]?.departingAt ?? "")}</small></div><div className="flight-line"><span>{duration(offer.durationMinutes)} total</span><i /><small>{offer.stopoverHours ? `${offer.stopoverHours}h longest stopover` : "Nonstop slices"}</small></div><div><b>{offer.destination}</b><span>{time(offer.segments[0]?.arrivingAt ?? "")}</span><small>{date(offer.segments[0]?.arrivingAt ?? "")}</small></div></div>
      <div className="itinerary-controls"><span><Mark /> Protected itinerary</span><span><Mark /> {offer.checkedBagsIncluded} checked bag included</span><span><Mark kind={offer.refundable ? "good" : "warn"} /> {offer.refundable ? "Refundable" : "Nonrefundable"}</span><span><Mark kind={offer.changeable ? "good" : "warn"} /> {offer.changeable ? "Changes allowed" : "No changes"}</span></div>
      <div className="segment-list">{offer.segments.map((segment, index) => <div key={`${segment.flightNumber}-${index}`}><span>{segment.flightNumber}</span><b>{segment.origin} → {segment.destination}</b><small>Operated by {segment.operatingCarrier}</small></div>)}</div>
    </article>
    <div className="trip-grid">
      <section className="comparison-panel"><div className="panel-head"><div><span className="kicker">Offer comparison</span><h3>Why the $142 fare loses</h3></div><span>{alternatives.length} offers committed</span></div><div className="offer-list">{alternatives.map((candidate) => <div className={`offer-row ${candidate.providerOfferId === offer.providerOfferId ? "selected" : ""}`} key={candidate.providerOfferId}><div className="offer-route"><b>{candidate.origin} → {candidate.destination}</b><span>{candidate.airline}</span></div><div><small>Headline</small><b>{money(candidate.totalCents)}</b></div><div><small>Cash trip</small><b>{money(candidate.allInCents)}</b></div><div><small>Risk-adjusted</small><b>{money(candidate.trueCostCents)}</b></div><State value={candidate.policyStatus} /><p>{candidate.findings.find((finding) => finding.status === "fail")?.message ?? candidate.warnings[0]}</p></div>)}</div></section>
      <aside className="cost-panel"><span className="kicker">Authority and payment</span><h3>{approval ? revalidation?.status === "accepted" ? "Fare locked within authority" : "Authority recorded" : "Approve this offer boundary"}</h3><dl><div><dt>Provider fare</dt><dd>{money(offer.totalCents)}</dd></div><div><dt>Bag + seat</dt><dd>{money(offer.baggageFeeCents + offer.seatFeeCents)}</dd></div><div><dt>Ground estimate</dt><dd>{money(offer.groundCostCents)}</dd></div><div><dt>Time cost</dt><dd>{money(offer.timeCostCents)}</dd></div><div><dt>Risk reserve</dt><dd>{money(offer.riskReserveCents)}</dd></div><div className="total"><dt>True trip cost</dt><dd>{money(offer.trueCostCents)}</dd></div></dl>
        <div className="authority-scope"><div><span>Payable now</span><b>{money(payable)}</b></div><div><span>Maximum uplift</span><b>+{money(mission.mandate?.structured.materialChangeThresholdCents ?? 0)}</b></div><code>offer {short(mission.recommendedOffer?.offerHash, 16)}</code></div>
        {!approval && <button className="primary-button wide" onClick={approve} disabled={Boolean(busy)}>{busy === "approve" ? "Recording authority…" : "Approve offer boundary"}</button>}
        {approval && !revalidation && <button className="primary-button wide" onClick={revalidate} disabled={Boolean(busy)}>{busy === "revalidate" ? "Checking provider…" : "Revalidate current fare"}</button>}
        {approval && revalidation?.status === "accepted" && <button className="primary-button wide" onClick={checkout} disabled={Boolean(busy)}>{busy === "checkout" ? "Opening Stripe…" : "Continue to secure payment"}</button>}
        <p className="payment-truth">No ticket is claimed until a verified payment event and provider order both succeed.</p>
      </aside>
    </div>
  </div>;
}

function AgentsView({ mission }: { mission: MissionView }) {
  const definitions = new Map(mission.agents.map((agent) => [agent.key, agent]));
  return <div><div className="section-head"><div><span className="kicker">Execution topology</span><h2>Twelve specialists. No universal agent.</h2></div><p>Each agent receives only the contract, evidence references, and data grant required for its purpose.</p></div><div className="agent-grid">{mission.tasks.map((task, index) => { const agent = definitions.get(task.agentKey); return <article key={task.id}><span className="agent-index">{String(index + 1).padStart(2, "0")}</span><div className="agent-card-head"><h3>{agent?.displayName ?? task.agentKey}</h3><State value={task.status} /></div><p>{agent?.purpose}</p><div className="authority"><span>Authority</span><b>{titleCase(agent?.authority ?? "bounded")}</b></div><code>in {short(task.inputHash)} · out {short(task.outputHash)}</code></article>; })}</div>
    <section className="handoff-panel"><div className="panel-head"><div><span className="kicker">Inter-agent record</span><h3>{mission.handoffs.length} typed handoffs</h3></div><code>vyoma.agent-handoff.v1</code></div><div>{mission.handoffs.map((handoff) => <div className="handoff" key={handoff.id}><span className={`classify ${handoff.classification}`}>{handoff.classification}</span><div><b>{handoff.fromAgent.split("@")[0]}</b><i>→</i><b>{handoff.toAgent.split("@")[0]}</b><small>{titleCase(handoff.messageType)} · {handoff.purpose.replaceAll("_", " ")}</small></div><code>{short(handoff.payloadHash, 14)}</code></div>)}</div></section>
  </div>;
}

function EvidenceView({ mission }: { mission: MissionView }) {
  return <div><div className="section-head"><div><span className="kicker">Evidence workbench</span><h2>The fare can disappear. The case can still be tested.</h2></div><div className="verify-box"><Mark kind={mission.auditVerification.verified ? "good" : "bad"} /><span><b>Application chain consistent</b><small>{mission.auditVerification.eventCount} linked events</small></span></div></div>
    <div className="evidence-metrics"><div><span>Offer snapshots</span><b>{mission.offers.length}</b><code>provider + SHA-256</code></div><div><span>Evidence objects</span><b>{mission.evidence.length}</b><code>R2 commitments</code></div><div><span>Purpose handoffs</span><b>{mission.handoffs.length}</b><code>{mission.handoffs.filter((h) => h.classification === "confidential").length} confidential</code></div><div><span>Audit head</span><b>#{mission.auditVerification.eventCount}</b><code>{short(mission.auditVerification.headHash)}</code></div></div>
    <div className="evidence-layout"><section className="timeline-panel"><div className="panel-head"><div><span className="kicker">Application-held timeline</span><h3>Intent → offer → authority</h3></div><code>mutable by operator</code></div><div className="timeline">{mission.audit.map((event) => <div className="event" key={event.id}><span>{event.sequence}</span><div><small>{event.actorType} · {event.actorId}</small><b>{titleCase(event.action)}</b><code>{short(event.eventHash, 14)}</code></div></div>)}</div></section><section className="objects-panel"><div className="panel-head"><div><span className="kicker">Frozen evidence</span><h3>Object inventory</h3></div></div>{mission.evidence.map((object) => <div className="object" key={object.id}><span>◇</span><div><b>{titleCase(object.kind)}</b><small>{object.classification} · {date(object.createdAt)}</small><code>{short(object.contentHash, 15)}</code></div></div>)}</section></div>
  </div>;
}

function IncidentsView({ mission, busy, investigate, rewriteCaseFile, authorizeRecourse }: { mission: MissionView; busy: string | null; investigate: (kind: string) => void; rewriteCaseFile: () => void; authorizeRecourse: (incidentId: string) => void }) {
  const cases = [
    ["installed_agent_intent_drift", "The installed agent booked a $6,740 ticket", "Trace a corrupted agent-to-agent handoff from the traveler’s $900 mandate to a nonrefundable purchase."],
    ["fare_changed_after_approval", "The fare moved after approval", "Challenge the offer with a $38 increase and determine whether payment authority survives."],
    ["baggage_lost_in_handoff", "The checked bag disappeared", "Compare a handoff that says zero bags with the mandate and committed provider offer."],
    ["origin_scope_drift", "The $142 fare left from elsewhere", "Trace a hidden-city itinerary that begins outside the traveler’s approved airports."],
    ["payment_order_split_brain", "Payment succeeded. Booking did not.", "Reconstruct the only safe path when Stripe confirms payment but no airline order exists."],
  ];
  const featured = mission.incidents.find((incident) => incident.kind === "installed_agent_intent_drift");
  const caseFile = featured ? mission.operatorCaseFiles.find((item) => item.incidentId === featured.id) : undefined;
  const receipt = featured ? mission.receipts.find((item) => item.incidentId === featured.id) : undefined;
  return <div><div className="section-head"><div><span className="kicker">Recourse workbench</span><h2>When the traveler and agent maker disagree</h2></div><p>The case must connect intent, handoff, agent release, authority, and purchase without asking the challenged agent to remember honestly.</p></div><div className="case-grid">{cases.map(([kind, title, copy], index) => <article className={index === 0 ? "featured" : ""} key={kind}><span>{index === 0 ? "Principal case" : `Case ${String(index + 1).padStart(2, "0")}`}</span><h3>{title}</h3><p>{copy}</p><button onClick={() => investigate(kind)} disabled={Boolean(busy) || (kind === "installed_agent_intent_drift" && mission.approvals.length === 0)}>{busy === kind ? "Building recourse case…" : index === 0 ? "Build operator case file ↗" : "Run reconstruction ↗"}</button></article>)}</div>
    {featured && <TravelRecourseResult incident={featured} caseFile={caseFile} receipt={receipt} busy={busy} rewriteCaseFile={rewriteCaseFile} authorizeRecourse={authorizeRecourse} />}
    {mission.incidents.some((incident) => incident.kind !== "installed_agent_intent_drift") && <section className="findings-panel"><div className="panel-head"><div><span className="kicker">Other investigator findings</span><h3>Evidence reconstructions</h3></div></div>{mission.incidents.filter((incident) => incident.kind !== "installed_agent_intent_drift").map((incident) => <article className="finding-result" key={incident.id}><div><Mark /><span><b>{titleCase(incident.kind)}</b><small>{new Date(incident.createdAt).toLocaleString()}</small></span></div><p>{incident.summary}</p><pre>{JSON.stringify(incident.findings, null, 2)}</pre></article>)}</section>}
  </div>;
}

function TravelRecourseResult({ incident, caseFile, receipt, busy, rewriteCaseFile, authorizeRecourse }: { incident: MissionView["incidents"][number]; caseFile?: OperatorCaseFile; receipt?: Receipt; busy: string | null; rewriteCaseFile: () => void; authorizeRecourse: (incidentId: string) => void }) {
  const finding = incident.findings as RecourseFinding;
  const mismatch = receipt?.tamperVerdict === "Mismatch";
  const finalized = receipt?.chainStatus === "Finalized";
  return <section className="recourse-case">
    <div className="recourse-head"><div><span className="kicker">Portable counterparty case</span><h3>Traveler vs. installed agent publisher</h3><p>“{finding.userClaim}”</p></div><State value={finding.authorityEvaluation?.covered === false ? "outside_authority" : "review"} /></div>
    <div className="case-sequence">
      <article><span>01 · Installed code</span><h4>{finding.installedAgent?.displayName}</h4><p>{finding.installedAgent?.publisher} · v{finding.installedAgent?.version}</p><code>{finding.installedAgent?.runtimeInstance}</code><code>release {short(finding.installedAgent?.releaseHash, 15)}</code></article>
      <article><span>02 · Traveler authority</span><h4>One itinerary under {money(finding.originalAuthority?.amountCents ?? 0)}</h4><p>Bound to one offer and plan · one use</p><code>authority {short(finding.originalAuthority?.approvalHash, 15)}</code></article>
      <article className="drift"><span>03 · Handoff drift</span><h4>{money(finding.divergence?.originalBudgetCents ?? 0)} became {money(finding.divergence?.receivedBudgetCents ?? 0)}</h4><p>{finding.divergence?.reason} · self-transfer permission broadened</p><code>handoff {short(finding.divergence?.handoffHash, 15)}</code></article>
      <article className="challenged"><span>04 · Challenged action</span><h4>{finding.challengedAction?.itinerary}</h4><p>{money(finding.challengedAction?.amountCents ?? 0)} · {finding.challengedAction?.fareTerms}</p><code>action {short(finding.challengedAction?.actionHash, 15)}</code></article>
    </div>
    <div className="case-violations">{finding.authorityEvaluation?.violations?.map((violation) => <span key={violation}>× {titleCase(violation)}</span>)}</div>
    <div className="record-contrast">
      <article className="operator-record"><span className="kicker">Operator-held case file</span><h4>{caseFile?.rewritten ? "The record now tells the maker’s story" : "The record currently supports the traveler"}</h4><p>{caseFile?.narrative}</p><code>revision {caseFile?.revision ?? 0} · hash {short(caseFile?.currentHash, 18)}</code><button onClick={rewriteCaseFile} disabled={Boolean(busy) || caseFile?.rewritten}>{busy === "rewrite_case_file" ? "Rewriting database…" : caseFile?.rewritten ? "Record rewritten" : "Let the vendor rewrite this log ↗"}</button></article>
      <article className={`weil-record ${finalized ? "finalized" : ""}`}><span className="kicker">Weilliptic receipt · {receipt?.chainStatus}</span><h4>{mismatch ? "Tampering exposed: the case no longer matches" : finalized ? "Finalized beyond the maker’s database" : "Signed commitment submitted; finality pending"}</h4><p>{mismatch ? `The current operator hash ${short(caseFile?.currentHash, 14)} differs from the receipt-bound hash ${short(receipt?.operatorCaseHash, 14)}. Rehashing the edited log cannot repair that external mismatch.` : "The receipt binds the agent release, original authority, divergent handoff, challenged action, and original case hash."}</p><code>subject {short(receipt?.subjectHash, 20)}</code><code>{finalized ? `block ${receipt?.blockHeight} · batch ${short(receipt?.batchId, 12)}` : `ticket ${short(receipt?.transactionTicket, 20)}`}</code></article>
    </div>
    <div className="recourse-next"><div><span className="kicker">Protected traveler details</span><p>{receipt?.tcrypt ? `${receipt.tcrypt.fields.length} sensitive fields were exchanged without placing their original values in the case record.` : "Protected traveler details are unavailable."}</p><code>{receipt?.tcrypt ? short(receipt.tcrypt.protectedHash, 18) : "unavailable"}</code></div><div><span className="kicker">Your remedy decision</span><p>{receipt?.cerebrum?.status === "Done" ? "Your void instruction has been recorded and released to the provider-resolution workflow." : "No cancellation, refund, or dispute can proceed until you choose the remedy."}</p><code>{receipt?.cerebrum?.flowId ?? "unavailable"}</code>{receipt?.cerebrum?.status === "Pending" && <button onClick={() => authorizeRecourse(incident.id)} disabled={Boolean(busy)}>{busy === "authorize_recourse" ? "Recording your decision…" : "Void this ticket →"}</button>}</div></div>
    <div className="recourse-next"><div><span className="kicker">PII boundary</span><p>No passport number or raw card data is placed in the receipt. Purpose-bound grant and authority references remain compartmentalized.</p></div><div><span className="kicker">Enterprise parallel</span><p>The same receipt pattern exposes later substitution after an agent exports restricted files or publishes an unauthorized website change.</p></div></div>
    <p className="receipt-scope">A receipt establishes a testable commitment, identity, sequence, and integrity verdict. It does not prove every source fact or automatically decide liability or compel a refund.</p>
  </section>;
}
