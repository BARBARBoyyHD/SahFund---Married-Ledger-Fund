import assert from "node:assert/strict";
import test from "node:test";
import { forecast, monthsUntil } from "./forecast.ts";
import {
  formatDate,
  formatInstantDate,
  formatRemaining,
  formatRupiah,
  formatRupiahInput,
  parseRupiahInput,
  parseRupiahMinor,
  rupiahCaretIndex,
  rupiahToMinor,
} from "./money.ts";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

test("formatRupiah groups in id-ID and keeps the sign", () => {
  assert.equal(formatRupiah(123456700), "Rp 1.234.567");
  assert.equal(formatRupiah(0), "Rp 0");
  assert.equal(formatRupiah(-5000000), "−Rp 50.000");
});

test("formatDate renders a calendar date in id-ID without shifting the day", () => {
  assert.equal(formatDate("2027-06-03"), "3 Juni 2027");
  assert.equal(formatDate("2026-11-05"), "5 November 2026");
});

test("formatInstantDate renders an expiry instant as the Jakarta calendar day", () => {
  // 18:00 UTC is already the next day in Jakarta (UTC+7) - the owner's date, not UTC's.
  assert.equal(formatInstantDate(new Date("2026-12-08T18:00:00Z")), "9 Desember 2026");
  assert.equal(formatInstantDate(new Date("2026-12-08T04:00:00Z")), "8 Desember 2026");
});

test("formatRemaining shows a blank for no budget and an unclamped over-budget sign", () => {
  assert.equal(formatRemaining(null, false), "—");
  assert.equal(formatRemaining(5000000, false), "Rp 50.000");
  assert.equal(formatRemaining(-5000000, true), "+Rp 50.000");
});

test("rupiahToMinor never produces a fraction", () => {
  assert.equal(rupiahToMinor(49000), 4900000);
  assert.equal(formatRupiah(rupiahToMinor(49000)), "Rp 49.000");
});

test("formatRupiahInput groups digits while typing and strips non-digits", () => {
  assert.equal(formatRupiahInput(""), "");
  assert.equal(formatRupiahInput("1"), "1");
  assert.equal(formatRupiahInput("1500"), "1.500");
  assert.equal(formatRupiahInput("1500000"), "1.500.000");
  assert.equal(formatRupiahInput("1000000000"), "1.000.000.000");

  // A paste or another grouping style normalizes to the same digits.
  assert.equal(formatRupiahInput("Rp 1.500.000"), "1.500.000");
  assert.equal(formatRupiahInput("1,500,000"), "1.500.000");
  assert.equal(formatRupiahInput("12abc"), "12");

  // Leading zeros collapse to the number the user meant.
  assert.equal(formatRupiahInput("007"), "7");
  assert.equal(formatRupiahInput("000"), "0");

  // A copied bank amount with sen keeps its whole rupiah, not a 100x value
  // (`1.500.000,00` must never become 150.000.000).
  assert.equal(formatRupiahInput("1.500.000,00"), "1.500.000");
  assert.equal(formatRupiahInput("1500,00"), "1.500");
  assert.equal(formatRupiahInput("1,500,000.00"), "1.500.000");
  // Deleting the last digit of `1.500` gives `1.50`, which is digits, not sen.
  assert.equal(formatRupiahInput("1.50"), "150");
});

test("rupiahCaretIndex keeps the caret by digit position, clamped", () => {
  const formatted = "1.500.000";
  assert.equal(rupiahCaretIndex(formatted, 0), 0);
  assert.equal(rupiahCaretIndex(formatted, 1), 1, "after the first digit, before the dot");
  assert.equal(rupiahCaretIndex(formatted, 4), 5, "after the fourth digit, before the next dot");
  assert.equal(rupiahCaretIndex(formatted, 7), formatted.length, "after the last digit");
  assert.equal(rupiahCaretIndex(formatted, 99), formatted.length);
});

test("parseRupiahInput accepts how people type rupiah and refuses fractions", () => {
  assert.equal(parseRupiahInput("50.000.000"), 50_000_000);
  assert.equal(parseRupiahInput("Rp 50.000.000"), 50_000_000);
  assert.equal(parseRupiahInput("50000000"), 50_000_000);
  assert.equal(parseRupiahInput(" 1 234 567 "), 1_234_567);

  // Empty is "no value", not zero — the caller decides what that means.
  assert.equal(parseRupiahInput(""), null);
  assert.equal(parseRupiahInput("Rp"), null);
  // Minor units are not a thing users type: a fractional rupiah is refused, not rounded.
  assert.equal(parseRupiahInput("50,5"), null);
  assert.equal(parseRupiahInput("1.234,56"), null);
  // Beyond 2^53 the digits stop being exact, so refuse instead of storing a wrong number.
  assert.equal(parseRupiahInput("99999999999999999999"), null);
});

test("parseRupiahMinor reads a printed statement amount as exact minor units", () => {
  assert.equal(parseRupiahMinor("Rp 1.234.567"), 123_456_700);
  assert.equal(parseRupiahMinor("1.234.567"), 123_456_700);
  assert.equal(parseRupiahMinor("250000"), 25_000_000);
  assert.equal(parseRupiahMinor("-Rp 750.000"), -75_000_000);
  assert.equal(parseRupiahMinor("(Rp 750.000)"), -75_000_000);
  // Sen are exact — the Rp 0.05 totals tolerance exists because banks print them.
  assert.equal(parseRupiahMinor("Rp 1.234,5"), 123_450);
  assert.equal(parseRupiahMinor("Rp 1.234,56"), 123_456);
  assert.equal(parseRupiahMinor("Rp 1.234,56 "), 123_456);

  // Ambiguous or malformed amounts are refused, never guessed (US-44).
  assert.equal(parseRupiahMinor(""), null);
  assert.equal(parseRupiahMinor("Rp"), null);
  assert.equal(parseRupiahMinor("1,234"), null);
  assert.equal(parseRupiahMinor("1.234,567"), null);
  assert.equal(parseRupiahMinor("12.34"), null);
  assert.equal(parseRupiahMinor("abc"), null);
  assert.equal(parseRupiahMinor("99999999999999999999"), null);
});

test("money past 2^53 minor units is refused, not silently rounded (SPEC E4)", () => {
  const maxRupiah = Math.floor(Number.MAX_SAFE_INTEGER / 100);

  // 2^53-1 rupiah is a safe rupiah but its minor product is not an exact integer.
  assert.equal(parseRupiahInput("9007199254740991"), null);
  assert.throws(() => rupiahToMinor(Number.MAX_SAFE_INTEGER), RangeError);

  // The boundary is still accepted, and its minor product is the largest exact one.
  assert.equal(parseRupiahInput(String(maxRupiah)), maxRupiah);
  assert.equal(rupiahToMinor(maxRupiah), maxRupiah * 100);
  assert.equal(rupiahToMinor(-maxRupiah), -maxRupiah * 100);

  assert.throws(() => rupiahToMinor(maxRupiah + 1), RangeError);
  assert.throws(() => rupiahToMinor(-maxRupiah - 1), RangeError);
});

test("monthsUntil counts whole months and never returns zero", () => {
  assert.equal(monthsUntil(day("2027-06-01"), day("2026-11-03")), 6);
  assert.equal(monthsUntil(day("2027-06-01"), day("2026-12-03")), 5);
  assert.equal(monthsUntil(day("2026-11-01"), day("2026-11-03")), 1);
});

test("funded when the projected deposits cover the remaining bills", () => {
  const f = forecast({
    balanceMinor: rupiahToMinor(50_000_000),
    committedUnpaidMinor: rupiahToMinor(20_000_000),
    remainingBudgetMinor: 0,
    plannedMonthlyDepositMinor: rupiahToMinor(5_000_000),
    weddingDate: day("2027-06-03"),
    today: day("2026-11-03"),
  });
  assert.equal(f.status, "funded");
  assert.equal(f.shortfallAmountMinor, 0);
  assert.equal(f.requiredMonthlyDepositMinor, 0);
});

test("shortfall names the gap and the monthly deposit that closes it", () => {
  const f = forecast({
    balanceMinor: rupiahToMinor(10_000_000),
    committedUnpaidMinor: rupiahToMinor(60_000_000),
    remainingBudgetMinor: rupiahToMinor(10_000_000),
    plannedMonthlyDepositMinor: rupiahToMinor(2_000_000),
    weddingDate: day("2027-06-03"),
    today: day("2026-11-03"),
  });
  assert.equal(f.monthsLeft, 7);
  assert.equal(f.status, "shortfall");
  // need 70jt, balance 10jt + 7 x 2jt = 24jt, gap 46jt; 60jt / 7 months = 8.571.429 rounded up
  assert.equal(f.shortfallAmountMinor, rupiahToMinor(46_000_000));
  assert.equal(f.requiredMonthlyDepositMinor, 8_571_429 * 100);
});
