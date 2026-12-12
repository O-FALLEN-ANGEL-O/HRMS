import { it, expect } from "vitest";
import { sha256HexSync } from "./sha256";
import { createHash } from "node:crypto";
it("matches node", () => {
  for (const s of ["", "abc", "héllo ₹ 🎉", "x".repeat(1000)]) expect(sha256HexSync(s)).toBe(createHash("sha256").update(s).digest("hex"));
});
