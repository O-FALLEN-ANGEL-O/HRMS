// Bindings declared in wrangler.jsonc. Regenerate with `npm run cf-typegen` after changing it.
interface CloudflareEnv {
  RL_IP?: RateLimit;
  RL_PAGE?: RateLimit;
  RL_WRITE?: RateLimit;
  RL_AUTH?: RateLimit;
  RL_API?: RateLimit;
  RL_HEAVY?: RateLimit;
  RL_ACT_FAST?: RateLimit;
  RL_ACT_SLOW?: RateLimit;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  DB: D1Database;
  ORG: DurableObjectNamespace<import("./src/db/org-do").OrgDatabase>;
  AI: Ai;
  ASSETS: Fetcher;
  WORKER_SELF_REFERENCE: Fetcher;
  DEMO_MODE: string;
  /** Optional: Resend API key for sending email. Without it, emails are kept in the outbox only. */
  RESEND_API_KEY?: string;
  /** Optional: sender, e.g. "HR+ <hr@praxel.space>". */
  EMAIL_FROM?: string;
}

declare module "*.wasm" {
  const mod: WebAssembly.Module;
  export default mod;
}
