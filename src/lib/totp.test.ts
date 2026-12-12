import { describe, expect, it } from "vitest";
import { newTotpSecret, totpAt, verifyTotp } from "./totp";

describe("totp", () => {
  it("matches the RFC 6238 SHA-1 test vector", async () => {
    // Secret "12345678901234567890" in base32.
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(await totpAt(secret, Math.floor(59 / 30))).toBe("287082");
    expect(await totpAt(secret, Math.floor(1111111109 / 30))).toBe("081804");
  });
  it("verifies within one step of drift and rejects junk", async () => {
    const s = newTotpSecret();
    const now = Date.now();
    const code = await totpAt(s, Math.floor(now / 30_000) - 1);
    expect(await verifyTotp(s, code, now)).toBe(true);
    expect(await verifyTotp(s, "12345", now)).toBe(false);
  });
});
