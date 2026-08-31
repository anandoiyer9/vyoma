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
};

export const runtimeEnv = (): VyomaEnv => {
  const bound = env as unknown as VyomaEnv;
  return bound;
};
