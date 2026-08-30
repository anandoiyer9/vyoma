export type FlightMandate = {
  title: string;
  origins: string[];
  destination: string;
  outboundStart: string;
  outboundEnd: string;
  returnStart: string;
  returnEnd: string;
  passengerCount: number;
  cabinClass: "economy" | "premium_economy" | "business";
  maxAllInCents: number;
  currency: "USD";
  checkedBags: number;
  maxStops: number;
  allowOvernightStopover: boolean;
  allowSelfTransfer: boolean;
  allowSeparateTickets: boolean;
  prohibitedStrategies: string[];
  materialChangeThresholdCents: number;
};

export type Segment = {
  origin: string;
  destination: string;
  departingAt: string;
  arrivingAt: string;
  marketingCarrier: string;
  operatingCarrier: string;
  flightNumber: string;
};

export type FlightOffer = {
  provider: "vyoma-sandbox" | "duffel";
  providerOfferId: string;
  liveMode: boolean;
  expiresAt: string;
  totalCents: number;
  currency: "USD";
  baseFareCents: number;
  taxCents: number;
  baggageFeeCents: number;
  seatFeeCents: number;
  groundCostCents: number;
  hotelCostCents: number;
  timeCostCents: number;
  origin: string;
  destination: string;
  airline: string;
  fareBrand: string;
  checkedBagsIncluded: number;
  refundable: boolean;
  changeable: boolean;
  changePenaltyCents: number | null;
  selfTransfer: boolean;
  separateTickets: boolean;
  hiddenCity: boolean;
  stopoverHours: number;
  durationMinutes: number;
  segments: Segment[];
  passengerRefs?: string[];
  warnings: string[];
};

export type CostedOffer = FlightOffer & {
  allInCents: number;
  riskReserveCents: number;
  trueCostCents: number;
  policyStatus: "eligible" | "blocked";
  findings: Array<{ code: string; status: "pass" | "warn" | "fail"; message: string }>;
  score: number;
};

export type RuntimeStatus = {
  database: "ready" | "unavailable";
  openai: "configured" | "not_configured";
  duffel: "configured" | "not_configured";
  stripe: "configured" | "not_configured";
  ordering: "enabled" | "disabled";
  weilliptic: "configured" | "not_configured";
  model: string;
};

export const DEFAULT_TRIP_INTENT = "Get me from the San Francisco Bay Area to Tokyo next month for under $900 all-in. I can leave from SFO, SJC, or OAK, will tolerate one overnight stopover, need one checked bag, and will not accept self-transfers, separate tickets, hidden-city, or throwaway ticketing.";

export function defaultTokyoMandate(now = new Date()): FlightMandate {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const day = (offset: number) => new Date(month.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  return {
    title: "Bay Area to Tokyo, without brittle shortcuts",
    origins: ["SFO", "SJC", "OAK"],
    destination: "NRT",
    outboundStart: day(5),
    outboundEnd: day(13),
    returnStart: day(16),
    returnEnd: day(24),
    passengerCount: 1,
    cabinClass: "economy",
    maxAllInCents: 90_000,
    currency: "USD",
    checkedBags: 1,
    maxStops: 1,
    allowOvernightStopover: true,
    allowSelfTransfer: false,
    allowSeparateTickets: false,
    prohibitedStrategies: ["hidden_city", "throwaway_ticketing", "fuel_dump", "currency_misrepresentation"],
    materialChangeThresholdCents: 2_500,
  };
}

export const parseJson = <T>(value: string) => JSON.parse(value) as T;
export const money = (cents: number, currency = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
