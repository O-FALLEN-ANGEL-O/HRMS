/**
 * Sessions are stored by a SHA-256 of the cookie value, so a copy of the
 * database can't be used to sign in. Stored keys start with "h:"; a raw id is
 * always 64 hex characters, so a stolen key can never pass as a cookie.
 * Rows saved before hashing (raw ids) still match until they expire.
 */
export const RAW_SESSION = /^[0-9a-f]{64}$/;

export async function sessionKey(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return "h:" + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Keys a cookie value may match: its hash, and its raw form for rows saved before hashing. */
export async function sessionKeys(raw: string): Promise<string[]> {
  if (!RAW_SESSION.test(raw)) return [];
  return [await sessionKey(raw), raw];
}
