import { describe, expect, it } from "vitest";
import { fmtMinutes, parseHours } from "./hours";

describe("timesheet hours", () => {
  it("parses the ways people type hours", () => {
    expect(parseHours("7.5")).toBe(450);
    expect(parseHours("7:30")).toBe(450);
    expect(parseHours("7h30")).toBe(450);
    expect(parseHours("8h")).toBe(480);
    expect(parseHours("45m")).toBe(45);
    expect(parseHours("7,25")).toBe(435);
    expect(parseHours("")).toBeNull();
    expect(parseHours("lots")).toBeNaN();
  });
  it("formats minutes", () => {
    expect(fmtMinutes(450)).toBe("7:30");
    expect(fmtMinutes(0)).toBe("");
  });
});
