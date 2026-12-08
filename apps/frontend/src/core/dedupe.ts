import { createHash } from "node:crypto";

/**
 * The one dedupe implementation (AGENTS §3/§7). The tuple is pinned by ERD §5 and
 * ITA §5: `sha256(workspaceId | date | time | amountMinor | balanceMinor | ref)`.
 *
 * Pure and deterministic: the same components always produce the same 64-char hex,
 * which is what lets `UNIQUE (workspaceId, dedupeHash)` refuse a duplicate manual row.
 * The hash is computed app-side because SQLite/D1 has no sha256() (rule P6).
 */
export type DedupeInput = {
  workspaceId: string;
  /** `YYYY-MM-DD`, the stored `occurredOn` text. */
  date: string;
  /** `HH:mm` from the statement; empty for manual rows. */
  time: string;
  /** Signed minor units (positive = money in). */
  amountMinor: number;
  /** Printed running balance; 0 for manual rows (not applicable). */
  balanceMinor: number;
  /** Bank reference; empty for manual rows. */
  ref: string;
};

/** The pinned tuple's statement-side fields, in order (ERD §5 / ITA §5). */
function transactionTuple(input: DedupeInput): string {
  return [input.date, input.time, String(input.amountMinor), String(input.balanceMinor), input.ref].join("|");
}

export function dedupeHash(input: DedupeInput): string {
  // The workspace prefix is what makes the same row safe to record in two workspaces.
  return createHash("sha256")
    .update(`${input.workspaceId}|${transactionTuple(input)}`)
    .digest("hex");
}
