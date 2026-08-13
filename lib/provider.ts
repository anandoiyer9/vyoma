import type { FlightMandate, FlightOffer, Segment } from "./contracts";
import { runtimeEnv } from "./runtime-env";

export class FlightProviderError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = "FlightProviderError"; }
}

function tripDates(mandate: FlightMandate) {
  return { outbound: mandate.outboundStart, inbound: mandate.returnStart };
}

function sandboxOffers(mandate: FlightMandate): FlightOffer[] {
  const { outbound, inbound } = tripDates(mandate);
  const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
  const segment = (origin: string, destination: string, day: string, start: string, end: string, marketingCarrier: string, operatingCarrier: string, flightNumber: string): Segment => ({ origin, destination, departingAt: `${day}T${start}:00Z`, arrivingAt: `${day}T${end}:00Z`, marketingCarrier, operatingCarrier, flightNumber });
  return [
    {
      provider: "vyoma-sandbox", providerOfferId: "sandbox_hidden_142", liveMode: false, expiresAt, totalCents: 14_200, currency: "USD", baseFareCents: 8_900, taxCents: 5_300, baggageFeeCents: 17_000, seatFeeCents: 0, groundCostCents: 20_500, hotelCostCents: 14_000, timeCostCents: 18_000,
      origin: "SMF", destination: mandate.destination, airline: "Example Pacific", fareBrand: "Basic", checkedBagsIncluded: 0, refundable: false, changeable: false, changePenaltyCents: null, selfTransfer: true, separateTickets: true, hiddenCity: true, stopoverHours: 9, durationMinutes: 1_580,
      segments: [segment("SMF", "SFO", outbound, "04:20", "05:18", "XP", "XP", "214"), segment("SFO", "KIX", outbound, "08:15", "16:15", "XP", "XP", "88"), segment("KIX", "NRT", inbound, "10:10", "11:30", "XP", "XP", "141")], warnings: ["Hidden-city destination mismatch", "Separate tickets", "Self-transfer", "Checked bag cannot be used safely"],
    },
    {
      provider: "vyoma-sandbox", providerOfferId: "sandbox_sjc_684", liveMode: false, expiresAt, totalCents: 68_400, currency: "USD", baseFareCents: 57_600, taxCents: 10_800, baggageFeeCents: 0, seatFeeCents: 2_900, groundCostCents: 8_200, hotelCostCents: 0, timeCostCents: 8_000,
      origin: "SJC", destination: mandate.destination, airline: "Example Air + Nippon Link", fareBrand: "Standard", checkedBagsIncluded: 1, refundable: false, changeable: true, changePenaltyCents: 19_900, selfTransfer: true, separateTickets: true, hiddenCity: false, stopoverHours: 4, durationMinutes: 1_255,
      segments: [segment("SJC", "LAX", outbound, "06:15", "07:40", "EA", "EA", "441"), segment("LAX", "NRT", outbound, "11:50", "16:10", "NL", "NL", "7")], warnings: ["Separate tickets", "Baggage must be reclaimed", "Missed connection is not protected"],
    },
    {
      provider: "vyoma-sandbox", providerOfferId: "sandbox_sfo_731", liveMode: false, expiresAt, totalCents: 73_100, currency: "USD", baseFareCents: 61_200, taxCents: 11_900, baggageFeeCents: 0, seatFeeCents: 0, groundCostCents: 2_800, hotelCostCents: 0, timeCostCents: 4_500,
      origin: "SFO", destination: mandate.destination, airline: "Nippon Link", fareBrand: "Economy Flex Light", checkedBagsIncluded: 1, refundable: false, changeable: true, changePenaltyCents: 12_500, selfTransfer: false, separateTickets: false, hiddenCity: false, stopoverHours: 2, durationMinutes: 1_070,
      segments: [segment("SFO", "HND", outbound, "12:20", "16:25", "NL", "NL", "105"), segment("HND", "SFO", inbound, "16:45", "09:20", "NL", "NL", "106")], warnings: ["Offer is not refundable", "Changes incur a fee"],
    },
    {
      provider: "vyoma-sandbox", providerOfferId: "sandbox_oak_768", liveMode: false, expiresAt, totalCents: 76_800, currency: "USD", baseFareCents: 64_100, taxCents: 12_700, baggageFeeCents: 7_500, seatFeeCents: 0, groundCostCents: 6_100, hotelCostCents: 0, timeCostCents: 8_000,
      origin: "OAK", destination: mandate.destination, airline: "Northern Star", fareBrand: "Economy Saver", checkedBagsIncluded: 0, refundable: false, changeable: false, changePenaltyCents: null, selfTransfer: false, separateTickets: false, hiddenCity: false, stopoverHours: 3, durationMinutes: 1_220,
      segments: [segment("OAK", "YVR", outbound, "07:10", "09:23", "NS", "NS", "304"), segment("YVR", "NRT", outbound, "12:35", "15:10", "NS", "NS", "3")], warnings: ["Checked bag costs extra", "Ticket cannot be changed"],
    },
    {
      provider: "vyoma-sandbox", providerOfferId: "sandbox_sfo_829", liveMode: false, expiresAt, totalCents: 82_900, currency: "USD", baseFareCents: 69_900, taxCents: 13_000, baggageFeeCents: 0, seatFeeCents: 0, groundCostCents: 2_800, hotelCostCents: 0, timeCostCents: 0,
      origin: "SFO", destination: mandate.destination, airline: "Pacific Meridian", fareBrand: "Main Cabin", checkedBagsIncluded: 1, refundable: false, changeable: true, changePenaltyCents: 9_900, selfTransfer: false, separateTickets: false, hiddenCity: false, stopoverHours: 0, durationMinutes: 950,
      segments: [segment("SFO", "NRT", outbound, "10:40", "14:20", "PM", "PM", "1"), segment("NRT", "SFO", inbound, "17:15", "10:35", "PM", "PM", "2")], warnings: ["Offer is not refundable"],
    },
  ];
}

type DuffelSegment = { origin?: { iata_code?: string }; destination?: { iata_code?: string }; departing_at?: string; arriving_at?: string; marketing_carrier?: { iata_code?: string; name?: string }; operating_carrier?: { iata_code?: string; name?: string }; marketing_carrier_flight_number?: string };
type DuffelOffer = { id: string; expires_at: string; live_mode: boolean; total_amount: string; total_currency: string; base_amount?: string; tax_amount?: string; owner?: { name?: string }; passengers?: Array<{ id?: string }>; slices?: Array<{ duration?: string; segments?: DuffelSegment[] }>; conditions?: { refund_before_departure?: { allowed?: boolean; penalty_amount?: string | null }; change_before_departure?: { allowed?: boolean; penalty_amount?: string | null } } };

function cents(value: string | undefined) { return Math.round(Number(value ?? "0") * 100); }
function minutes(duration?: string) { const match = duration?.match(/PT(?:(\d+)H)?(?:(\d+)M)?/); return match ? Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) : 0; }
function duffelToOffer(raw: DuffelOffer): FlightOffer {
  const segments = (raw.slices ?? []).flatMap((slice) => slice.segments ?? []).map((x): Segment => ({ origin: x.origin?.iata_code ?? "???", destination: x.destination?.iata_code ?? "???", departingAt: x.departing_at ?? "", arrivingAt: x.arriving_at ?? "", marketingCarrier: x.marketing_carrier?.name ?? x.marketing_carrier?.iata_code ?? "Unknown", operatingCarrier: x.operating_carrier?.name ?? x.operating_carrier?.iata_code ?? "Unknown", flightNumber: `${x.marketing_carrier?.iata_code ?? ""}${x.marketing_carrier_flight_number ?? ""}` }));
  const origin = segments[0]?.origin ?? "???";
  const destination = segments[Math.max(0, Math.floor(segments.length / 2) - 1)]?.destination ?? segments.at(-1)?.destination ?? "???";
  const total = cents(raw.total_amount);
  const base = cents(raw.base_amount);
  const refundable = Boolean(raw.conditions?.refund_before_departure?.allowed);
  const changeable = Boolean(raw.conditions?.change_before_departure?.allowed);
  return { provider: "duffel", providerOfferId: raw.id, liveMode: raw.live_mode, expiresAt: raw.expires_at, totalCents: total, currency: raw.total_currency.toUpperCase() as "USD", baseFareCents: base, taxCents: cents(raw.tax_amount) || Math.max(0, total - base), baggageFeeCents: 0, seatFeeCents: 0, groundCostCents: origin === "SFO" ? 2800 : origin === "SJC" ? 8200 : 6100, hotelCostCents: 0, timeCostCents: 0, origin, destination, airline: raw.owner?.name ?? "Airline", fareBrand: "Provider offer", checkedBagsIncluded: 0, refundable, changeable, changePenaltyCents: raw.conditions?.change_before_departure?.penalty_amount ? cents(raw.conditions.change_before_departure.penalty_amount) : null, selfTransfer: false, separateTickets: false, hiddenCity: false, stopoverHours: 0, durationMinutes: (raw.slices ?? []).reduce((sum, slice) => sum + minutes(slice.duration), 0), segments, passengerRefs: (raw.passengers ?? []).map((passenger) => passenger.id).filter((value): value is string => Boolean(value)), warnings: ["Baggage allowance requires provider confirmation", refundable ? "Refundable conditions reported" : "Not reported as refundable"] };
}

async function duffelRequest(path: string, init?: RequestInit) {
  const env = runtimeEnv();
  if (!env.DUFFEL_ACCESS_TOKEN) throw new FlightProviderError("duffel_not_configured", "Duffel is not configured");
  const response = await fetch(`${env.DUFFEL_API_BASE || "https://api.duffel.com"}${path}`, { ...init, headers: { Authorization: `Bearer ${env.DUFFEL_ACCESS_TOKEN}`, "Duffel-Version": "v2", Accept: "application/json", "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await response.json() as { data?: unknown; errors?: unknown };
  if (!response.ok) throw new FlightProviderError("duffel_request_failed", `Duffel returned HTTP ${response.status}`);
  return body.data;
}

export async function searchFlightOffers(mandate: FlightMandate, mode: "sandbox" | "duffel") {
  if (mode === "sandbox") return sandboxOffers(mandate);
  const searches = await Promise.all(mandate.origins.map(async (origin) => {
    const slices = [{ origin, destination: mandate.destination, departure_date: mandate.outboundStart }, { origin: mandate.destination, destination: origin, departure_date: mandate.returnStart }];
    return duffelRequest("/air/offer_requests?return_offers=true&supplier_timeout=20000", { method: "POST", body: JSON.stringify({ data: { slices, passengers: Array.from({ length: mandate.passengerCount }, () => ({ type: "adult" })), cabin_class: mandate.cabinClass } }) }) as Promise<{ offers?: DuffelOffer[] }>;
  }));
  const offers = searches.flatMap((data) => data.offers ?? []).filter((offer) => offer.total_currency.toUpperCase() === "USD").map(duffelToOffer);
  if (offers.length === 0) throw new FlightProviderError("no_provider_offers", "The provider returned no USD offers for this search");
  return offers;
}

export async function revalidateProviderOffer(offer: FlightOffer) {
  if (offer.provider === "vyoma-sandbox") return { ...offer, expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString() };
  const data = await duffelRequest(`/air/offers/${encodeURIComponent(offer.providerOfferId)}`) as DuffelOffer;
  return duffelToOffer(data);
}

export type ProviderPassenger = { title: string; gender: "m" | "f"; givenName: string; familyName: string; bornOn: string; email: string; phoneNumber: string };

export async function createDuffelOrder(offer: FlightOffer, passengers: ProviderPassenger[]) {
  const env = runtimeEnv();
  if (offer.provider !== "duffel") throw new FlightProviderError("provider_order_not_supported", "Only Duffel offers can create airline orders");
  if (env.VYOMA_ORDERING_ENABLED !== "true") throw new FlightProviderError("ordering_disabled", "Live airline ordering is disabled");
  if (!offer.passengerRefs || offer.passengerRefs.length !== passengers.length) throw new FlightProviderError("passenger_reference_mismatch", "Provider passenger references do not match the approved party");
  const data = await duffelRequest("/air/orders", { method: "POST", body: JSON.stringify({ data: {
    type: "instant",
    selected_offers: [offer.providerOfferId],
    payments: [{ type: "balance", amount: (offer.totalCents / 100).toFixed(2), currency: offer.currency }],
    passengers: passengers.map((passenger, index) => ({ id: offer.passengerRefs?.[index], title: passenger.title, gender: passenger.gender, given_name: passenger.givenName, family_name: passenger.familyName, born_on: passenger.bornOn, email: passenger.email, phone_number: passenger.phoneNumber })),
  } }) }) as { id?: string; booking_reference?: string; total_amount?: string; total_currency?: string; live_mode?: boolean };
  if (!data.id) throw new FlightProviderError("provider_order_invalid", "Duffel returned no order ID");
  return data;
}
