# Vyoma

Vyoma is an accountable flight-purchasing agent. It searches authorized offer providers, calculates the true trip cost, binds payment authority to a specific offer and ceiling, revalidates immediately before payment, and preserves the evidence needed to reconstruct failures.

The name is derived from Sanskrit *vyoma*—sky or expanse—without using visual or verbal stereotypes. The application uses the Devanagari fragment `व्यो` only as a restrained wordmark detail.

## The product story

A traveler asks for a Bay Area to Tokyo trip under $900 all-in, with one checked bag, no self-transfer, no separate tickets, and no hidden-city or throwaway ticketing. Five provider offers include a sensational `$142` headline fare. Vyoma recommends a `$731` protected itinerary because the low fare leaves from an unauthorized airport, relies on abandoned segments, requires separate tickets, and becomes more expensive after baggage, positioning, hotel, time, and risk.

Immediately before payment, Vyoma revalidates the selected offer. A price, route, fare-condition, or transfer change outside the approved boundary stops checkout and requests new authority.

The primary recourse scenario follows an independently installed travel assistant. A corrupted agent-to-agent handoff turns a $900 trip ceiling into $9,000 and broadens a no-self-transfer constraint. The agent issues a $6,740 nonrefundable ticket. Vyoma connects the traveler’s original intent, the divergent handoff, the exact agent release/runtime instance, the one-off approval, and the challenged action into a portable case for the airline, payment provider, agent publisher, or adjudicator.

This `weilliptic` branch starts from the identical operator-controlled case file. It binds the original agent release, authority, divergent handoff, challenged action, and case hash to a wallet-signed Weilliptic receipt. The Recourse workbench performs the same real database rewrite as `main`; the edited record receives a valid new local hash, while the receipt comparison changes to `Mismatch` and exposes the substitution. TCrypt mask/unmask and a Cerebrum human-authority checkpoint use current configured contract IDs and fail closed when those contracts are unavailable.

## Real system boundaries

- **OpenAI Responses API** converts arbitrary natural language to a strict flight mandate. It uses `store: false`, a versioned prompt, strict Structured Outputs, and application validation.
- **Duffel** is the live flight-offer and airline-order adapter. Live ordering is separately capability-gated and requires an encrypted, non-synthetic passenger profile.
- **Stripe Checkout** accepts payment only after exact approval and accepted provider revalidation. Only signature-verified webhooks can mark payment complete.
- **Cloudflare D1 and R2** hold workflow state, typed handoffs, provider offers, restricted evidence, and encrypted passenger profiles.
- **Operator case files** persist the installed-agent release, authority, divergent handoff, challenged action, and case package while making the mainstream custody weakness directly testable.
- **Deterministic code** calculates money and policy. An LLM cannot approve, reprice, charge, or mark a flight booked.

The default Tokyo scenario is a versioned evidence fixture. It is not live inventory and never claims a real ticket was issued. Missing providers fail closed rather than inventing success.

## Application surfaces

- **Trip** — mandate, recommended itinerary, offer comparison, true cost, approval, revalidation, and payment.
- **Agent network** — bounded agents, authority contracts, task state, and typed inter-agent messages.
- **Evidence** — committed provider offers, R2 objects, hash-linked audit events, and chain verification.
- **Recourse** — the traveler-versus-agent-publisher case, a persisted vendor-log rewrite, and fare, baggage, origin, and payment/order reconstructions.

## Local development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and configure only the external providers you intend to exercise. Keep live airline ordering disabled until provider credentials, Stripe webhooks, passenger encryption, reconciliation operations, and commercial authorization have been reviewed.

## Verification

```bash
npm run db:generate
npm run lint
npm test
npm run test:build
```

All bundled travelers, passport fragments, airlines, offers, prices, orders, and incidents are synthetic. Vyoma is not an airline, travel agent, ticket issuer, fare guarantee, or legal interpretation of carrier conditions.
