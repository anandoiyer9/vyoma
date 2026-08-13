import type { CostedOffer, FlightMandate, FlightOffer } from "./contracts";

export function costAndEvaluate(offer: FlightOffer, mandate: FlightMandate): CostedOffer {
  const baggageGap = Math.max(0, mandate.checkedBags - offer.checkedBagsIncluded);
  const baggage = baggageGap > 0 ? offer.baggageFeeCents : 0;
  const allInCents = offer.totalCents + baggage + offer.seatFeeCents + offer.groundCostCents + offer.hotelCostCents;
  const riskReserveCents = offer.hiddenCity ? 40_000 : offer.selfTransfer ? 35_000 : offer.separateTickets ? 20_000 : !offer.changeable ? 8_000 : 0;
  const trueCostCents = allInCents + offer.timeCostCents + riskReserveCents;
  const findings: CostedOffer["findings"] = [
    { code: "ALL_IN_BUDGET", status: allInCents <= mandate.maxAllInCents ? "pass" : "fail", message: `Cash trip cost ${allInCents <= mandate.maxAllInCents ? "fits" : "exceeds"} the ${Math.round(mandate.maxAllInCents / 100)} USD limit.` },
    { code: "ORIGIN_SCOPE", status: mandate.origins.includes(offer.origin) ? "pass" : "fail", message: mandate.origins.includes(offer.origin) ? `${offer.origin} is an approved origin.` : `${offer.origin} is outside the approved origin set.` },
    { code: "SELF_TRANSFER", status: !offer.selfTransfer || mandate.allowSelfTransfer ? "pass" : "fail", message: offer.selfTransfer ? "Connections are not protected by one ticket." : "Connections remain on one protected itinerary." },
    { code: "SEPARATE_TICKETS", status: !offer.separateTickets || mandate.allowSeparateTickets ? "pass" : "fail", message: offer.separateTickets ? "The itinerary uses separate tickets." : "The itinerary is sold as one offer." },
    { code: "HIDDEN_CITY", status: offer.hiddenCity ? "fail" : "pass", message: offer.hiddenCity ? "The itinerary depends on intentionally abandoning a segment." : "The itinerary reaches the ticketed destination." },
    { code: "BAGGAGE", status: baggageGap === 0 || baggage > 0 ? "pass" : "warn", message: baggageGap === 0 ? "The required checked bag is included." : `The required checked bag adds ${Math.round(baggage / 100)} USD.` },
    { code: "CHANGE_CONDITIONS", status: offer.changeable ? "pass" : "warn", message: offer.changeable ? "Changes are permitted under the reported fare conditions." : "No change right is reported for this fare." },
    { code: "OFFER_EXPIRY", status: Date.parse(offer.expiresAt) > Date.now() ? "pass" : "fail", message: `Offer expires at ${offer.expiresAt}.` },
  ];
  const policyStatus = findings.some((finding) => finding.status === "fail") ? "blocked" : "eligible";
  const score = trueCostCents + offer.durationMinutes * 4 + (offer.refundable ? -5_000 : 0);
  return { ...offer, baggageFeeCents: baggage, allInCents, riskReserveCents, trueCostCents, policyStatus, findings, score };
}

export function rankOffers(offers: FlightOffer[], mandate: FlightMandate) {
  return offers.map((offer) => costAndEvaluate(offer, mandate)).sort((a, b) => (a.policyStatus === b.policyStatus ? a.score - b.score : a.policyStatus === "eligible" ? -1 : 1));
}
