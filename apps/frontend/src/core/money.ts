/**
 * Rupiah, in minor units (1/100 rupiah). Integers only: no float ever holds money.
 * DESIGN.md types every figure as `Rp 1.234.567` in id-ID grouping.
 */

export const MINOR_PER_RUPIAH = 100;

/**
 * Largest whole-rupiah amount whose minor product is still an exact integer
 * (2^53-1 minor units ≈ Rp 90 trillion) — SPEC §10 E4. Beyond it the multiply
 * silently rounds, so both entry points refuse instead of storing a wrong number.
 */
const MAX_RUPIAH = Math.floor(Number.MAX_SAFE_INTEGER / MINOR_PER_RUPIAH);

const grouping = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export function formatRupiah(minor: number): string {
  const negative = minor < 0;
  const rupiah = Math.round(Math.abs(minor) / MINOR_PER_RUPIAH);
  return `${negative ? "−" : ""}Rp ${grouping.format(rupiah)}`;
}

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  // The column is a calendar date (`YYYY-MM-DD`); UTC keeps it from sliding a day.
  timeZone: "UTC",
});

/** The `date` column's ISO text to the id-ID form the user reads (AGENTS §6). */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(`${iso}T00:00:00Z`));
}

const instantFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  // Instants (a token's expiry) read in the user's Jakarta day, not the UTC one.
  timeZone: "Asia/Jakarta",
});

/** A `Date` instant (e.g. a share link's expiry) to the id-ID day the user reads. */
export function formatInstantDate(date: Date): string {
  return instantFormat.format(date);
}

/**
 * The report's "Sisa" cell: `null` = no budget set ("—", never a fake zero); an
 * over-budget remainder is never clamped and reads "+Rp 500.000" in danger colour.
 */
export function formatRemaining(remainingMinor: number | null, overBudget: boolean): string {
  if (remainingMinor === null) return "—";
  return overBudget
    ? `+${formatRupiah(Math.abs(remainingMinor))}`
    : formatRupiah(remainingMinor);
}

/** Whole rupiah to minor units, for form input that collects thousands. */
export function rupiahToMinor(rupiah: number): number {
  const whole = Math.round(rupiah);
  if (!Number.isSafeInteger(whole) || Math.abs(whole) > MAX_RUPIAH) {
    throw new RangeError("rupiahToMinor: amount exceeds the safe minor-unit range (SPEC E4)");
  }
  return whole * MINOR_PER_RUPIAH;
}

/**
 * A form's rupiah input (`"Rp 50.000.000"`, `"50.000.000"`, `"50000000"`) to whole
 * rupiah, or `null` when there is nothing usable. Grouping separators are dropped;
 * a fractional amount (`"50,5"`, `"1.234,56"`) is refused rather than rounded — money
 * is integer rupiah and minor units, never a float. An amount whose minor product
 * would exceed 2^53-1 is refused too (SPEC §10 E4).
 */
export function parseRupiahInput(input: string): number | null {
  const trimmed = input.trim();
  if (/[,.]\d{1,2}$/.test(trimmed)) return null;

  const digits = trimmed.replace(/[^\d]/g, "");
  if (!digits) return null;

  const rupiah = Number(digits);
  return Number.isSafeInteger(rupiah) && rupiah <= MAX_RUPIAH ? rupiah : null;
}

/**
 * A rupiah form input's live text: only digits survive (a pasted `Rp 1.500.000` or
 * `1,500,000` normalizes to the same digits), then id-ID grouping (`1500000` →
 * `1.500.000`). Empty stays empty; leading zeros collapse (`007` → `7`, `000` → `0`) so
 * the first digit typed is the number. BigInt keeps the grouping exact at any length —
 * no float touches the text (`parseRupiahInput` still owns the range check).
 *
 * A copied amount may carry sen (`1.500.000,00`). Its decimal tail is dropped (whole
 * rupiah is what this app stores) — but only when the separator is id-ID's comma or the
 * whole part is already grouped, so deleting a digit (`1.500` → `1.50`) is not read as
 * sen and silently turned into `1`.
 */
export function formatRupiahInput(raw: string): string {
  const trimmed = raw.trim();
  const cents = /^(.*)([,.])(\d{1,2})$/.exec(trimmed);
  const whole = cents && (cents[2] === "," || /[,.]/.test(cents[1])) ? cents[1] : trimmed;

  const digits = whole.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
  return digits ? grouping.format(BigInt(digits)) : "";
}

/**
 * The caret index for a grouped string: immediately after the `digitsBefore`-th digit,
 * clamped to the text. Used by the shared money input so editing `1.500.000` mid-string
 * keeps the cursor by digit position instead of jumping to the end.
 */
export function rupiahCaretIndex(formatted: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0;

  let seen = 0;
  for (let index = 0; index < formatted.length; index++) {
    if (/\d/.test(formatted[index])) {
      seen += 1;
      if (seen === digitsBefore) return index + 1;
    }
  }

  return formatted.length;
}

/**
 * A *statement's* printed rupiah (`Rp 1.234.567`, `1.234.567`, `1.234.567,89`,
 * `-Rp 750.000`, `(Rp 750.000)`) to integer minor units, or `null` when it is not a
 * number this app is willing to store.
 *
 * Stricter than `parseRupiahInput` on purpose: sen are exact (two decimals, which is
 * what the Rp 0.05 totals tolerance is about), grouping must be well formed, and an
 * ambiguous amount (`1,234`) is refused rather than guessed — a wrong number is worse
 * than a parse failure the user can see (US-44).
 *
 * shortcut: id-ID conventions only (`.` groups, `,` decimals). A bank exporting
 * en-US decimals needs a mapping option; add it when such a file actually appears.
 */
export function parseRupiahMinor(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const parenthesised = /^\(.*\)$/.test(trimmed);
  const body = trimmed
    .replace(/^\(|\)$/g, "")
    .replace(/rp\.?/gi, "")
    .replace(/\s/g, "");
  const negative = parenthesised || body.startsWith("-");
  const digits = body.startsWith("-") ? body.slice(1) : body;

  // Whole rupiah with optional well-formed `.` grouping, optional `,dd` decimals.
  const match = /^(?:(\d{1,3}(?:\.\d{3})*)|(\d+))(?:,(\d{1,2}))?$/.exec(digits);
  if (!match) return null;

  const rupiah = Number((match[1] ?? match[2]).replace(/\./g, ""));
  const sen = match[3] ? Number(match[3].padEnd(2, "0")) : 0;
  const minor = rupiah * MINOR_PER_RUPIAH + sen;
  if (!Number.isSafeInteger(minor) || rupiah > MAX_RUPIAH) return null;

  return negative ? -minor : minor;
}
