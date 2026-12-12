import { describe, expect, it } from "vitest";
import { actionsFor, detectSensitive, guideFor, personaFor, splitSources, suggestionsFor } from "./intents";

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
