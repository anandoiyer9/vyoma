# Security and privacy boundaries

## Passenger data

Search and ranking use passenger count, not identity. Passenger names, birth date, email, phone, and travel-document data belong to a restricted R2 vault and are never placed in agent handoffs, model prompts, logs, Stripe metadata, or ordinary audit payloads.

Non-synthetic profiles require AES-256-GCM encryption with an operator-provided 32-byte key. The ciphertext IV is object metadata; the encryption key remains a hosted secret. Real deployments should replace the single environment key with a managed KMS and per-subject envelope encryption.

The included Maya profile is synthetic and deliberately cannot create a live order. The starter R2 object includes only a passport last-four and records that the full number is not stored.

## Model data

The OpenAI request excludes identity and payment fields, uses strict Structured Outputs, and sets `store: false`. A schema-valid response is validated again in application code. Refusal, incomplete response, transport failure, or missing credentials produces failure—not a fabricated mandate.

## Provider input

Carrier, offer, fare-rule, and support text are untrusted data. They cannot change tool permissions, traveler authority, provider credentials, or policy. The application uses IDs and structured fields for commercial decisions and preserves the original provider response commitment.

## Payments and orders

Stripe keys, Duffel tokens, the PII key, and webhook secret are hosted secrets. Raw card data never reaches Vyoma. Stripe Checkout creation is idempotent per approval, webhook signatures have a five-minute tolerance, and provider events are deduplicated.

Live ordering remains disabled unless all three conditions hold: capability flag enabled, accepted revalidation exists, and the traveler has a non-synthetic encrypted profile. A paid-but-unordered state enters reconciliation and cannot charge again.

## Production gaps

Before opening access beyond a private owner deployment, add tenant-scoped authorization, CSRF defenses for profile mutation, KMS-backed envelope encryption, data-retention jobs, privacy request workflows, provider-contract review, payment/refund operations, fraud controls, monitoring, alert delivery, and travel-agent/licensing analysis for every market served.

## Disputes involving an installed agent

An installed assistant is treated as a separate, versioned principal. Its publisher, release commitment, install reference, runtime instance, and granted permissions are captured before evaluating the challenged booking. This matters when the user did not build the agent and the agent maker controls the ordinary logs.

The receipt payload excludes passport numbers, passenger contact details, PAN/CVC, payment tokens, and chain-of-thought. It commits only hashes and non-secret case references. The Weilliptic wallet export is available only to server runtime code and must be stored as a hosted secret. Submission does not equal finality, and finality does not equal fault or an automatic right to refund.
