# Agent contracts

| Agent | Input | Output | Authority |
|---|---|---|---|
| Mandate interpreter | Traveler intent | Typed flight mandate | Propose only |
| Airport radius | Approved origins and coarse traveler location reference | Airport and ground-cost options | Read only |
| Date flexibility | Date windows | Bounded date grid | Read only |
| Offer discovery | Search contract | Provider offer set | Provider reads only |
| Fare rules | Frozen offers | Baggage, refund, change, transfer findings | Block or warn |
| True trip cost | Offers and mandate | Cash, time, risk, and policy values | Calculate only |
| Itinerary composer | Costed eligible offers | Recommended plan and alternatives | Recommend only |
| Authorization gate | Exact trip plan | Expiring payment authority | Customer action required |
| Offer revalidator | Authority and provider offer | Accepted or reapproval required | Block on change |
| Payment steward | Accepted revalidation | Stripe Checkout Session | Approved amount only |
| Order steward | Verified payment/provider event | Flight order or reconciliation state | Verified events only |
| Incident investigator | Evidence graph | Findings with provenance | Read only |

The orchestrator controls sequencing; no specialist may call another specialist implicitly or acquire the authority of its recipient. Every handoff declares its purpose, schema, classification, optional data grant, payload hash, sender, and recipient.
