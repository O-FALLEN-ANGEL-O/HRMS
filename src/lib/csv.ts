import { callText, rustCore } from "./core-wasm";

/** CSV that opens cleanly in Excel and Google Sheets, with formula injection blocked. Built by the Rust core (rust/comp/src/csv.rs). */
export function toCsv(rows: Record<string, unknown>[], columns?: string[]) {
  const c = rustCore();
  if (c) {
    const out = callText(c, "csv", JSON.stringify({ rows, columns }));
    if (!out.startsWith('{"error"')) return out;
  }
  return toCsvTs(rows, columns);
}

/** TypeScript reference for `toCsv`; tests check the Rust output against it. */
export function toCsvTs(rows: Record<string, unknown>[], columns?: string[]) {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}

export function fileResponse(body: string, name: string, type = "text/csv; charset=utf-8") {
  return new Response(body, {
    headers: { "content-type": type, "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" },
  });
}
