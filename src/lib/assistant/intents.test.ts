import { describe, expect, it } from "vitest";
import { actionsFor, detectSensitive, guideFor, leaveIntent, parseDates, personaFor, splitSources, suggestionsFor } from "./intents";

describe("assistant intents", () => {
  it("routes crisis and conduct messages to a person", () => {
    expect(detectSensitive("I want to die")?.kind).toBe("crisis");
    expect(detectSensitive("my manager keeps harassing me")?.kind).toBe("conduct");
    expect(detectSensitive("how do I resign?")?.kind).toBe("exit");
    expect(detectSensitive("how many leave days do I have")).toBeNull();
    // "assessment" must not trip on "assess"
    expect(detectSensitive("when is the performance assessment")).toBeNull();
  });

  it("suggests actions the role can take", () => {
    expect(actionsFor("can I claim my internet bill", "employee")[0]?.href).toBe("/expenses");
    expect(actionsFor("approve pending requests", "employee")).toEqual([]);
    expect(actionsFor("approve pending requests", "manager")[0]?.href).toBe("/approvals");
    expect(actionsFor("leave and expense", "employee")).toHaveLength(2);
  });

  it("treats employees with reports as managers", () => {
    expect(personaFor("employee", 3)).toBe("manager");
    expect(personaFor("employee", 0)).toBe("employee");
    expect(personaFor("admin", 3)).toBe("admin");
  });

  it("puts page suggestions first and hides staff-only guide entries", () => {
    expect(suggestionsFor("employee", "/expenses")[0]).toMatch(/internet/);
    expect(suggestionsFor("admin", null)).toHaveLength(4);
    expect(guideFor("employee").some((g) => g.title === "Running payroll")).toBe(false);
    expect(guideFor("hr").some((g) => g.title === "Running payroll")).toBe(true);
  });
});

describe("splitSources", () => {
  it("reads plain, bold and bracketed source lines", () => {
    expect(splitSources("You have **8** days.\nSources: leave, holidays")).toEqual({ body: "You have **8** days.", ids: ["leave", "holidays"], none: false });
    expect(splitSources("Hi\n**Sources:** [policy:pol_1], [guide:2]").ids).toEqual(["policy:pol_1", "guide:2"]);
    expect(splitSources("Not sure.\nSources: none").none).toBe(true);
    expect(splitSources("No line at all").ids).toEqual([]);
  });
});

describe("leave intent", () => {
  const today = "2026-12-12"; // a Saturday
  it("parses relative and absolute dates", () => {
    expect(parseDates("tomorrow", today)).toEqual(["2026-12-13"]);
    expect(parseDates("friday", today)).toEqual(["2026-12-18"]);
    expect(parseDates("24 dec to 26 dec", today)).toEqual(["2026-12-24", "2026-12-26"]);
    expect(parseDates("jan 2", today)).toEqual(["2027-01-02"]);
  });
  it("builds a prefilled request link", () => {
    const a = leaveIntent("apply casual leave on 24 dec to 26 dec", today, [{ code: "CL", name: "Casual leave" }]);
    expect(a?.href).toBe("/time-off?new=1&from=2026-12-24&to=2026-12-26&type=CL");
    expect(leaveIntent("how many leave days do I have", today, [])).toBeNull();
  });
});
