import { describe, expect, it } from "vitest";
import { classify, guard, MAX_BODY, type Limiter, type Limiters } from "./guard";

const req = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new Request(`https://hr.example${path}`, { ...init, headers: { "cf-connecting-ip": "1.2.3.4", ...init.headers } });

/** A limiter that allows `n` calls per key. */
const counter = (n: number): Limiter => {
  const seen = new Map<string, number>();
  return { limit: async ({ key }) => ({ success: (seen.set(key, (seen.get(key) ?? 0) + 1).get(key) ?? 0) <= n }) };
};

describe("edge guard", () => {
  it("classifies requests", () => {
    const h = new Headers();
    expect(classify("GET", "/_next/static/x.js", h)).toBeNull();
    expect(classify("GET", "/home", h)).toBe("page");
    expect(classify("POST", "/home", h)).toBe("write");
    expect(classify("POST", "/login", h)).toBe("auth");
    expect(classify("POST", "/", h)).toBe("auth");
    expect(classify("POST", "/invite/abc", h)).toBe("auth");
    expect(classify("GET", "/api/v1/employees", h)).toBe("api");
    expect(classify("POST", "/api/assistant", h)).toBe("heavy");
    expect(classify("GET", "/api/csv/people", h)).toBe("heavy");
  });
  it("blocks scanners, odd methods, huge bodies and long URLs", async () => {
    expect(await guard(req("/.env"), {})).toMatchObject({ ok: false, status: 404 });
    expect(await guard(req("/wp-login.php"), {})).toMatchObject({ ok: false, status: 404 });
    expect(await guard(req("/.well-known/security.txt"), {})).toMatchObject({ ok: true });
    expect(await guard(req("/home", { method: "PUT" }), {})).toMatchObject({ ok: false, status: 405 });
    expect(await guard(req("/api/v1/leave", { method: "DELETE" }), {})).toMatchObject({ ok: true });
    expect(await guard(req("/home", { method: "POST", headers: { "content-length": String(MAX_BODY + 1) } }), {})).toMatchObject({ ok: false, status: 413 });
    expect(await guard(req(`/home?q=${"x".repeat(5000)}`), {})).toMatchObject({ ok: false, status: 413 });
  });
  it("rate limits sign-in per IP", async () => {
    const env: Limiters = { RL_AUTH: counter(3) };
    for (let i = 0; i < 3; i++) expect((await guard(req("/login", { method: "POST" }), env)).ok).toBe(true);
    expect(await guard(req("/login", { method: "POST" }), env)).toMatchObject({ ok: false, status: 429, retryAfter: 60 });
    // Another IP still gets in.
    expect((await guard(req("/login", { method: "POST", headers: { "cf-connecting-ip": "5.6.7.8" } }), env)).ok).toBe(true);
  });
  it("counts pages per session, with an IP ceiling over everything", async () => {
    const env: Limiters = { RL_PAGE: counter(2), RL_IP: counter(5) };
    const as = (s: string) => req("/home", { headers: { cookie: `hrp_session=org.${s}` } });
    expect((await guard(as("a"), env)).ok).toBe(true);
    expect((await guard(as("a"), env)).ok).toBe(true);
    expect(await guard(as("a"), env)).toMatchObject({ ok: false, reason: "page" });
    expect((await guard(as("b"), env)).ok).toBe(true);
    expect((await guard(as("c"), env)).ok).toBe(true);
    // Sixth request from the same IP hits the ceiling even with a fresh cookie.
    expect(await guard(as("d"), env)).toMatchObject({ ok: false, reason: "ip" });
  });
});
