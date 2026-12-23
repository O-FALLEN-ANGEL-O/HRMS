import { describe, expect, it } from "vitest";
import { sessionKey, sessionKeys } from "./session-key";

const raw = "a".repeat(64);

describe("session keys", () => {
  it("stores a hash, not the cookie value", async () => {
    const k = await sessionKey(raw);
    expect(k).toMatch(/^h:[0-9a-f]{64}$/);
    expect(k).not.toContain(raw);
    expect(await sessionKey(raw)).toBe(k);
  });
  it("a cookie matches its hash and, for old rows, its raw form", async () => {
    expect(await sessionKeys(raw)).toEqual([await sessionKey(raw), raw]);
  });
  it("a stored key can't be used as a cookie", async () => {
    const stolen = await sessionKey(raw);
    expect(await sessionKeys(stolen)).toEqual([]);
    expect(await sessionKeys(stolen.slice(2))).not.toContain(stolen);
    expect(await sessionKeys("")).toEqual([]);
    expect(await sessionKeys("../x")).toEqual([]);
  });
});
