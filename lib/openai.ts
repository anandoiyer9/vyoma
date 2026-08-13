import { defaultTokyoMandate, type FlightMandate } from "./contracts";
import { runtimeEnv } from "./runtime-env";

const PROMPT_VERSION = "vyoma-flight-mandate-2026-08-13.1";
const categories = ["economy", "premium_economy", "business"];

const mandateSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    origins: { type: "array", items: { type: "string", pattern: "^[A-Z]{3}$" } },
    destination: { type: "string", pattern: "^[A-Z]{3}$" },
    outboundStart: { type: "string" }, outboundEnd: { type: "string" }, returnStart: { type: "string" }, returnEnd: { type: "string" },
    passengerCount: { type: "integer", minimum: 1, maximum: 9 },
    cabinClass: { type: "string", enum: categories },
    maxAllInCents: { type: "integer", minimum: 1 },
    currency: { type: "string", enum: ["USD"] },
    checkedBags: { type: "integer", minimum: 0, maximum: 9 },
    maxStops: { type: "integer", minimum: 0, maximum: 3 },
    allowOvernightStopover: { type: "boolean" }, allowSelfTransfer: { type: "boolean" }, allowSeparateTickets: { type: "boolean" },
    prohibitedStrategies: { type: "array", items: { type: "string" } },
    materialChangeThresholdCents: { type: "integer", minimum: 0 },
  },
  required: ["title", "origins", "destination", "outboundStart", "outboundEnd", "returnStart", "returnEnd", "passengerCount", "cabinClass", "maxAllInCents", "currency", "checkedBags", "maxStops", "allowOvernightStopover", "allowSelfTransfer", "allowSeparateTickets", "prohibitedStrategies", "materialChangeThresholdCents"],
  additionalProperties: false,
} as const;

export class ModelError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = "ModelError"; }
}

function outputText(body: Record<string, unknown>) {
  if (typeof body.output_text === "string") return body.output_text;
  if (!Array.isArray(body.output)) return null;
  for (const item of body.output) {
    if (!item || typeof item !== "object" || !Array.isArray((item as { content?: unknown }).content)) continue;
    for (const part of (item as { content: Array<Record<string, unknown>> }).content) if (part.type === "output_text" && typeof part.text === "string") return part.text;
  }
  return null;
}

function validate(candidate: unknown): FlightMandate {
  if (!candidate || typeof candidate !== "object") throw new ModelError("mandate_invalid", "Mandate is not an object");
  const x = candidate as Record<string, unknown>;
  if (!Array.isArray(x.origins) || x.origins.length === 0 || x.origins.some((v) => !/^[A-Z]{3}$/.test(String(v))) || !/^[A-Z]{3}$/.test(String(x.destination)) || typeof x.maxAllInCents !== "number" || x.currency !== "USD" || !categories.includes(String(x.cabinClass)) || typeof x.allowSelfTransfer !== "boolean" || !Array.isArray(x.prohibitedStrategies)) {
    throw new ModelError("mandate_invalid", "Model output failed application validation");
  }
  for (const key of ["outboundStart", "outboundEnd", "returnStart", "returnEnd"]) if (Number.isNaN(Date.parse(String(x[key])))) throw new ModelError("mandate_invalid", `Invalid date in ${key}`);
  return candidate as FlightMandate;
}

export async function resolveMandate(intent: string, template?: string) {
  if (template === "tokyo") return { mandate: defaultTokyoMandate(), providerMode: "versioned-scenario", promptVersion: "vyoma-tokyo-scenario@1", modelId: null, responseId: null };
  const env = runtimeEnv();
  if (!env.OPENAI_API_KEY) throw new ModelError("openai_not_configured", "Custom travel mandates require an OpenAI API key. Use the versioned Tokyo scenario or configure OpenAI.");
  const model = env.OPENAI_MODEL || "gpt-5.6-sol";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      store: false,
      reasoning: { effort: "none" },
      max_output_tokens: 1500,
      input: [
        { role: "system", content: "Convert the request into the exact flight mandate schema. Preserve explicit constraints. Resolve relative dates against 2026-08-13. Use IATA airport codes and USD cents. Do not infer consent to self-transfers, separate tickets, hidden-city, throwaway, fuel-dump, or point-of-sale misrepresentation. Do not include names, contacts, passport data, loyalty numbers, or payment data." },
        { role: "user", content: intent },
      ],
      text: { format: { type: "json_schema", name: "vyoma_flight_mandate", strict: true, schema: mandateSchema }, verbosity: "low" },
      metadata: { prompt_version: PROMPT_VERSION, workflow: "vyoma-mandate" },
    }),
  });
  const body = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new ModelError("openai_request_failed", `OpenAI returned HTTP ${response.status}`);
  if (body.status !== "completed") throw new ModelError("openai_response_incomplete", "OpenAI did not return a completed mandate");
  const text = outputText(body);
  if (!text) throw new ModelError("openai_output_missing", "OpenAI returned no structured mandate");
  return { mandate: validate(JSON.parse(text)), providerMode: "openai-responses", promptVersion: PROMPT_VERSION, modelId: typeof body.model === "string" ? body.model : model, responseId: typeof body.id === "string" ? body.id : null };
}
