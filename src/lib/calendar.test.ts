import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: vi.fn(), schema: {} }));
vi.mock("./org", () => ({ getOrg: vi.fn() }));
vi.mock("./queries", () => ({ holidaysFor: vi.fn() }));

const { classify, clampMonth, monthShift } = await import("./calendar");
const base = { today: "2026-12-15", tz: "UTC", weekend: [0, 6], rostered: false };
const at = (d: string, i: string, o: string | null) => ({ checkIn: `${d}T${i}:00Z`, checkOut: o ? `${d}T${o}:00Z` : null, mode: "office" as const });

describe("calendar days", () => {
  it("present, late and half day", () => {
    expect(classify({ ...base, date: "2026-12-14", att: at("2026-12-14", "09:00", "18:00") })).toMatchObject({ state: "office", late: false });
    expect(classify({ ...base, date: "2026-12-14", att: at("2026-12-14", "11:30", "19:00") }).late).toBe(true);
    expect(classify({ ...base, date: "2026-12-14", att: at("2026-12-14", "09:00", "12:00") }).state).toBe("half");
  });
  it("absent, missing clock-out, week off, holiday, leave", () => {
    expect(classify({ ...base, date: "2026-12-14" }).state).toBe("missing");
    expect(classify({ ...base, date: "2026-12-14", att: at("2026-12-14", "09:00", null) }).state).toBe("partial");
    expect(classify({ ...base, date: "2026-12-13" }).state).toBe("weekend");
    expect(classify({ ...base, date: "2026-12-11", holiday: "Founders day" }).state).toBe("holiday");
    expect(classify({ ...base, date: "2026-12-10", leave: { type: "Casual", half: false, status: "approved" } }).state).toBe("leave");
    expect(classify({ ...base, date: "2026-12-10", leave: { type: "Casual", half: false, status: "pending" } }).state).toBe("missing");
    expect(classify({ ...base, date: "2026-12-22", leave: { type: "Casual", half: false, status: "approved" } }).state).toBe("leave");
  });
  it("before joining is blank", () => {
    expect(classify({ ...base, date: "2026-12-10", joinedOn: "2026-12-12" }).state).toBe("none");
  });
  it("roster: no shift means day off, even on a weekday", () => {
    expect(classify({ ...base, rostered: true, date: "2026-12-14", shift: { shiftId: null, name: null, start: null, end: null, hue: null } }).state).toBe(
      "weekend",
    );
  });
  it("months stay within a year back and two ahead", () => {
    expect(clampMonth("2026-12", "2026-12-15")).toBe("2026-12");
    expect(clampMonth("2020-01", "2026-12-15")).toBe("2025-12");
    expect(clampMonth("2027-06", "2026-12-15")).toBe("2027-02");
    expect(clampMonth("junk", "2026-12-15")).toBe("2026-12");
    expect(monthShift("2026-12", 1)).toBe("2027-01");
  });
});
