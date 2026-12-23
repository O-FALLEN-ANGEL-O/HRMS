/** Time-based one-time passwords (RFC 6238, SHA-1, 6 digits, 30 s), as used by authenticator apps. */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newTotpSecret(bytes = 20) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  let bits = "";
  for (const x of b) bits += x.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

function base32Decode(s: string) {
  const clean = s.replace(/=+$/, "").replace(/\s/g, "").toUpperCase();
  let bits = "";
  for (const c of clean) {
    const v = B32.indexOf(c);
    if (v < 0) throw new Error("bad base32");
    bits += v.toString(2).padStart(5, "0");
  }
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}

export async function totpAt(secret: string, counter: number) {
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new ArrayBuffer(8);
  new DataView(msg).setBigUint64(0, BigInt(counter));
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1]! & 0xf;
  const code = (((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1_000_000;
  return String(code).padStart(6, "0");
}

/** Accepts the current code and one step either side, for clock drift. */
export async function verifyTotp(secret: string, code: string, at = Date.now()) {
  return (await matchTotp(secret, code, null, at)) !== null;
}

/**
 * The step a code belongs to, or null. A code from a step at or before `lastStep` is refused,
 * so a code someone saw over your shoulder (or replayed from a log) can't be used again.
 */
export async function matchTotp(secret: string, code: string, lastStep: number | null, at = Date.now()): Promise<number | null> {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(at / 30_000);
  for (const d of [0, -1, 1]) {
    const s = step + d;
    if (lastStep !== null && s <= lastStep) continue;
    if ((await totpAt(secret, s)) === c) return s;
  }
  return null;
}

export const otpauthUrl = (secret: string, account: string, issuer = "HR+") =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
