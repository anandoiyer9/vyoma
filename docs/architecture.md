# Vyoma architecture

Status: implementation baseline  
Scope: flight mandate through provider offer, authority, payment, order, and incident evidence

## Design principle

Vyoma separates probabilistic interpretation from commercial authority. Models may translate intent and synthesize findings. Deterministic code owns money, fare policy, approval, revalidation, payment scope, and order state.

```mermaid
flowchart LR
  T[Traveler] --> UI[Vyoma trip workbench]
  UI --> C[Server control plane]
  C --> D1[(D1 system of record)]
  C --> O[Durable orchestrator]
  O --> M[Mandate agent]
  O --> A[Airport and date agents]
  O --> F[Offer discovery]
  F --> Duffel[Duffel Offers and Orders]
  O --> R[Fare rules]
  O --> TC[True-cost engine]
  O --> P[Plan composer]
  P --> G[Human authority gate]
  G --> V[Offer revalidation]
  V --> Stripe[Stripe Checkout]
  Stripe --> W[Verified webhook]
  W --> OS[Order steward]
  OS --> Duffel
  D1 --> E[Evidence and incidents]
  E --> R2[(Restricted R2 objects)]
  Installed[Installed travel assistant] --> O
  E --> Receipt[Weilliptic receipt transaction]
  Receipt --> Weil[(WeilChain)]
```

## Purchase state machine

`interpreting → mandate_ready → searching → awaiting_approval → approved → revalidated → checkout_created → paid → ordered`

Material changes move the mission to `reapproval_required`. A verified payment without a confirmed provider order moves it to `payment_order_reconciliation`; the application explicitly forbids charging again.

## Authority contract

Traveler authority binds:

- one mission and trip-plan version;
- one provider offer ID and committed offer hash;
- one passenger party reference;
- one currency and maximum charge;
- a bounded fare-uplift tolerance;
- a short expiry no later than the provider offer expiry.

Checkout requires an accepted revalidation and recomputes payable amount. Any route, amount, currency, transfer topology, or ticketing change invalidates the authority.

## Agent model

An agent is a versioned server capability with a typed contract and limited authority. Every task persists its input commitment, output commitment, dependencies, data grant, attempts, state, safe error, evidence object, and timestamps. Inter-agent communication uses `vyoma.agent-handoff.v1`; ordinary messages carry evidence references and hashes instead of raw passenger data.

## Provider modes

- `vyoma-sandbox` is deterministic, synthetic inventory for evidence and failure testing. It cannot issue a ticket.
- `openai+duffel` uses OpenAI Structured Outputs for the mandate and authorized Duffel APIs for offers.
- Duffel ordering is a separate kill switch. A live order additionally requires a non-synthetic encrypted passenger profile and verified Stripe payment.

## Evidence

Material state changes append canonical JSON audit events chained by SHA-256. Provider offers and decision artifacts are frozen in R2 with D1 metadata. The chain is operator-controlled tamper evidence—not independent non-repudiation—and the UI describes it accordingly.

## Recourse contract

For `installed_agent_intent_drift`, the investigator produces `vyoma.recourse-package.v1`. It binds the traveler’s position, installed-agent publisher/version/release/runtime identity, original offer-and-plan authority, divergent-handoff hash, challenged-action hash, findings object, and application event hash. The confidential package remains in R2.

`vyoma-agent-recourse-receipt@1.0.0` submits selected commitments to the Weilliptic Auditor applet with the designated wallet. `Submitted` and `Finalized` are deliberately different states: no UI or API may call the commitment immutable without block and batch finality metadata. The receipt makes later package substitution detectable; it does not establish that every asserted fact is true or determine liability.
