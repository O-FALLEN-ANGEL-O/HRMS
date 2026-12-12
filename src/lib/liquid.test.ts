import { describe, expect, it } from "vitest";
import { panelPath, panelRows, restingEdge, rowOffsets } from "./liquid";

describe("liquid panel", () => {
  const offs = rowOffsets(20, () => 0.3);
  it("normalises offsets to 0..1", () => {
    expect(Math.min(...offs)).toBe(0);
    expect(Math.max(...offs)).toBe(1);
  });
  it("rests on the left at 0 and on the right at 1", () => {
    const a = panelRows(1000, 600, 0, offs);
    expect(a.every((r) => r.left === 0)).toBe(true);
    expect(a[5]!.right).toBeCloseTo(restingEdge(1000, 5 / 19));
    const b = panelRows(1000, 600, 1, offs);
    expect(b.every((r) => r.right === 1000)).toBe(true);
    expect(b[5]!.left).toBeCloseTo(1000 - restingEdge(1000, 5 / 19));
  });
  it("stretches mid-sweep and never inverts", () => {
    const m = panelRows(1000, 600, 0.5, offs);
    expect(m.every((r) => r.right >= r.left)).toBe(true);
    expect(Math.max(...m.map((r) => r.right - r.left))).toBeGreaterThan(480);
  });
  it("builds a closed path", () => {
    expect(panelPath(panelRows(1000, 600, 0.3, offs), 600)).toMatch(/^M.*Z$/);
  });
});
