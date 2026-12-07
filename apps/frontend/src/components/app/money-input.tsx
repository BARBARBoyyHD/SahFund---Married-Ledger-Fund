"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import { formatRupiahInput, rupiahCaretIndex } from "@/core/money";

// The caret must move before paint, but `useLayoutEffect` warns during SSR.
const useCaretEffect = typeof document === "undefined" ? useEffect : useLayoutEffect;

type MoneyInputProps = Omit<
  React.ComponentProps<"input">,
  "value" | "onChange" | "type" | "inputMode"
> & {
  value: string;
  onValueChange: (value: string) => void;
};

/**
 * The one rupiah text input (AGENTS §7): groups digits as they are typed (`1500000` →
 * `1.500.000`) and keeps the caret by digit position, so editing mid-string does not
 * jump to the end. A leaf — the caller owns its `Field`, state and validation; the
 * schema still parses the same rupiah text (`parseRupiahInput`).
 */
export function MoneyInput({ value, onValueChange, ...props }: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Set on change, consumed after the commit that writes the formatted value.
  const caretRef = useRef<number | null>(null);

  useCaretEffect(() => {
    const input = inputRef.current;
    const caret = caretRef.current;
    if (!input || caret === null) return;

    input.setSelectionRange(caret, caret);
    caretRef.current = null;
  });

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const raw = input.value;
    // Digits before the caret in what the user just typed — the position to keep.
    const digitsBefore = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, "").length;
    const next = formatRupiahInput(raw);
    const caret = rupiahCaretIndex(next, digitsBefore);

    // Same value (e.g. a typed letter) → React bails out and no commit runs the effect,
    // so sanitize the DOM here. React's controlled restore then sees value === input.value.
    if (next === value) {
      input.value = next;
      input.setSelectionRange(caret, caret);
      return;
    }

    caretRef.current = caret;
    onValueChange(next);
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      {...props}
      ref={inputRef}
      value={value}
      onChange={handleChange}
    />
  );
}
