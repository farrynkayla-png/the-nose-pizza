import type { Chat } from "./chat";

export interface Env {
  CHAT: DurableObjectNamespace<Chat>;
  // Secrets (set with `npx wrangler secret put NAME`)
  META_ACCESS_TOKEN: string;
  META_APP_SECRET: string;
  META_VERIFY_TOKEN: string;
  ANTHROPIC_API_KEY: string;
  NTFY_TOPIC: string;
  STOREKIT_WEBHOOK_SECRET?: string;
  // Settings (in wrangler.jsonc → vars)
  PHONE_NUMBER_ID: string;
  WABA_ID: string;
  STOREKIT_MCP_URL: string;
  MODEL: string;
  GRAPH_VERSION: string;
  TEST_MODE: string;
  NTFY_SERVER: string;
}
