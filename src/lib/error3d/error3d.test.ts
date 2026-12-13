import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ERRORS, errorInfo } from "./catalog";
import { scopedErrorCss } from "./styles";

const pub = join(__dirname, "../../../public");

describe("error pages", () => {
  it("covers every common HTTP and Cloudflare error", () => {
    for (const c of [
      "400",
      "401",
      "403",
      "404",
      "408",
      "413",
      "429",
      "500",
      "502",
      "503",
      "504",
      "520",
      "521",
      "522",
      "523",
      "524",
      "525",
      "526",
      "1015",
      "1020",
      "1027",
      "1101",
      "1102",
      "offline",
    ])
      expect(ERRORS[c], c).toBeTruthy();
    expect(errorInfo("599").family).toBe("storm");
    expect(errorInfo("1999").family).toBe("shield");
  });

  it("static pages carry Cloudflare's required tokens and stay small", () => {
    const need: [string, string][] = [
      ["errors/cf-5xx.html", "::CLOUDFLARE_ERROR_500S_BOX::"],
      ["errors/cf-1xxx.html", "::CLOUDFLARE_ERROR_1000S_BOX::"],
      ["errors/cf-challenge.html", "::CAPTCHA_BOX::"],
    ];
    for (const [f, token] of need) expect(readFileSync(join(pub, f), "utf8")).toContain(token);
    for (const f of [
      "errors/cf-5xx.html",
      "errors/cf-1xxx.html",
      "errors/cf-waf.html",
      "errors/cf-ip-block.html",
      "errors/cf-rate-limit.html",
      "errors/cf-challenge.html",
      "errors/maintenance.html",
      "errors/500.html",
      "offline.html",
    ]) {
      const html = readFileSync(join(pub, f), "utf8");
      expect(html).toContain("</head>");
      expect(html).not.toMatch(/<meta[^>]+name="referrer"/);
      expect(html).not.toMatch(/(src|href)="https?:\/\//);
      expect(statSync(join(pub, f)).size).toBeLessThan(1_500_000);
    }
  });

  it("scopes in-app styles so they can't leak", () => {
    const css = scopedErrorCss(".hr-error");
    expect(css).not.toMatch(/(^|})\s*(main|body|html)\s*\{/);
    expect(css).toContain("html[data-scheme=harbor] .hr-error");
  });
});
