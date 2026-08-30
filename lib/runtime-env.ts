import { env } from "cloudflare:workers";

export type VyomaEnv = {
  DB: D1Database;
  EVIDENCE?: R2Bucket;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  DUFFEL_ACCESS_TOKEN?: string;
  DUFFEL_API_BASE?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  VYOMA_ORDERING_ENABLED?: string;
  VYOMA_PUBLIC_ORIGIN?: string;
  PII_ENCRYPTION_KEY?: string;
  WEILLIPTIC_ACCOUNT_EXPORT?: string;
  WEILLIPTIC_SENTINEL_URL?: string;
  WEILLIPTIC_AUDITOR_SERVICE_NAME?: string;
};

export const runtimeEnv = (): VyomaEnv => {
  const bound = env as unknown as VyomaEnv;
  if (bound.WEILLIPTIC_ACCOUNT_EXPORT || typeof process === "undefined") return bound;
  return {
    ...bound,
    WEILLIPTIC_ACCOUNT_EXPORT: process.env.WEILLIPTIC_ACCOUNT_EXPORT,
    WEILLIPTIC_SENTINEL_URL: process.env.WEILLIPTIC_SENTINEL_URL,
    WEILLIPTIC_AUDITOR_SERVICE_NAME: process.env.WEILLIPTIC_AUDITOR_SERVICE_NAME,
  };
};
