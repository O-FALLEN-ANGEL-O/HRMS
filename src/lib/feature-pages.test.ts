import { describe, expect, it } from "vitest";
import { FEATURE_PAGES } from "./feature-pages";
import { GUIDE, guideSlug } from "./assistant/intents";

describe("feature pages", () => {
  it("link only to help articles that exist", () => {
    const slugs = new Set(GUIDE.map((g) => guideSlug(g.title)));
    for (const f of FEATURE_PAGES) for (const h of f.help ?? []) expect(slugs.has(h), `${f.slug} → ${h}`).toBe(true);
  });
  it("have unique slugs", () => expect(new Set(FEATURE_PAGES.map((f) => f.slug)).size).toBe(FEATURE_PAGES.length));
});
