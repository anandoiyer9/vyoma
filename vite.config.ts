import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  vars: {
    ...(process.env.WEILLIPTIC_ACCOUNT_EXPORT
      ? { WEILLIPTIC_ACCOUNT_EXPORT: process.env.WEILLIPTIC_ACCOUNT_EXPORT }
      : {}),
    WEILLIPTIC_SENTINEL_URL:
      process.env.WEILLIPTIC_SENTINEL_URL ?? "https://sentinel.weilliptic.ai",
    WEILLIPTIC_AUDITOR_SERVICE_NAME:
      process.env.WEILLIPTIC_AUDITOR_SERVICE_NAME ?? "auditor",
    ...(process.env.WEILLIPTIC_AUDITOR_CONTRACT_ID
      ? { WEILLIPTIC_AUDITOR_CONTRACT_ID: process.env.WEILLIPTIC_AUDITOR_CONTRACT_ID }
      : {}),
    ...(process.env.WEILLIPTIC_TCRYPT_CONTRACT_ID
      ? { WEILLIPTIC_TCRYPT_CONTRACT_ID: process.env.WEILLIPTIC_TCRYPT_CONTRACT_ID }
      : {}),
    ...(process.env.WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID
      ? { WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID: process.env.WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID }
      : {}),
    ...(process.env.WEILLIPTIC_CEREBRUM_NAMESPACE
      ? { WEILLIPTIC_CEREBRUM_NAMESPACE: process.env.WEILLIPTIC_CEREBRUM_NAMESPACE }
      : {}),
  },
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
      }),
    ],
  };
});
