import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** Security headers on every response. Scripts are same-origin only; inline is needed for Next's bootstrap. */
const CSP = [
  "default-src 'self'",
  // Cloudflare Web Analytics (cookieless) is injected by the platform.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://cloudflareinsights.com",
  "media-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Microphone for talking to Pip, location for optional clock-in location; nothing else.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Document uploads go through a Server Action (up to 8 MB per file).
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
};

export default nextConfig;

// Exposes the bindings from wrangler.jsonc to `next dev`. D1 and Durable Objects run locally.
// Workers AI is remote-only, so it's enabled only when you opt in (and are
// logged in to Cloudflare); otherwise AI features use their rule-based fallbacks.
initOpenNextCloudflareForDev({ remoteBindings: process.env.HRP_REMOTE_AI === "1" });
