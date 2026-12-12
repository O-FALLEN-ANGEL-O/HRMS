import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes, escapes and blocks formulas", () => {
    const out = toCsv([{ a: 'x,"y"', b: "=SUM(A1)", c: null }]);
    expect(out).toBe('﻿a,b,c\r\n"x,""y""",\'=SUM(A1),\r\n');
  });
});
