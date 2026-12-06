import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  poweredByHeader: false,
  // Document uploads go through a Server Action (up to 8 MB per file).
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
};

export default nextConfig;

// Exposes the bindings from wrangler.jsonc to `next dev`. D1 and Durable Objects run locally.
// Workers AI is remote-only, so it's enabled only when you opt in (and are
// logged in to Cloudflare); otherwise AI features use their rule-based fallbacks.
initOpenNextCloudflareForDev({ remoteBindings: process.env.HRP_REMOTE_AI === "1" });
