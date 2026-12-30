import "server-only";
import { z } from "zod";
import { UserError } from "./action";

/**
 * Two people editing the same record: each form carries the version it opened.
 * A save only lands if that version is still current (and bumps it by one).
 * Otherwise we throw this, the form keeps what they typed, and shows what the
 * other person saved, so nobody's work disappears without them knowing.
 */
export class ConflictError extends UserError {
  constructor(
    message: string,
    readonly version: number,
    readonly theirs: Record<string, string>,
  ) {
    super(message);
  }
}

/** The hidden `version` field. Optional so API clients that don't send it still work. */
export const versionField = z.coerce.number().int().positive().optional();

/** Whether the version a form opened is out of date. */
export const isStale = (opened: number | undefined, current: number) => opened !== undefined && opened !== current;

/** Builds the conflict error from the row as it is now, showing only the fields the form has. */
export function conflict(message: string, current: { version: number } & Record<string, unknown>, fields: string[]) {
  const theirs: Record<string, string> = {};
  for (const f of fields) {
    const v = current[f];
    theirs[f] = v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "on" : "") : String(v);
  }
  return new ConflictError(message, current.version, theirs);
}
