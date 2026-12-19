import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {} }) }));
vi.mock("@/db/client", () => ({ schema: {} }));
const { isSafeWebhookUrl } = await import("./webhooks");

describe("isSafeWebhookUrl", () => {
  it("allows public https hosts", () => {
    expect(isSafeWebhookUrl("https://hooks.slack.com/services/x")).toBe(true);
    expect(isSafeWebhookUrl("https://example.com:8443/hook")).toBe(true);
  });
  it.each([
    "http://example.com",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://2130706433/x",
    "https://0x7f000001/x",
    "https://10.0.0.5/x",
    "https://192.168.1.1/x",
    "https://172.20.0.1/x",
    "https://169.254.169.254/latest/meta-data",
    "https://100.64.0.1/x",
    "https://[::1]/x",
    "https://[fd00::1]/x",
    "https://printer.local/x",
    "https://db.internal/x",
    "https://intranet/x",
    "https://user:pass@example.com/x",
    "javascript:alert(1)",
  ])("blocks %s", (url) => expect(isSafeWebhookUrl(url)).toBe(false));
});
