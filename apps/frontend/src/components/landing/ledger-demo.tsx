import type { CSSProperties } from "react";

import { formatRupiah } from "@/core/money";
import { MemberChip } from "@/components/landing/member-chip";
import type { DemoRow } from "@/lib/landing-demo";

type Props = {
  rows: DemoRow[];
  openingMinor: number;
  closingMinor: number;
  pocket: string;
  period: string;
};

/**
 * The ledger as the couple reads it: every row carries its contributor, and the running
 * total that feeds the forecast sits underneath.
 */
export function LedgerDemo({
  rows,
  openingMinor,
  closingMinor,
  pocket,
  period,
}: Props) {
  return (
    <div
      data-ui
      className="rounded-md border border-gold bg-surface px-4 py-5 text-ink shadow-card lg:px-7 lg:py-6"
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-bold">{pocket}</p>
        <p className="text-small text-ink-muted">Contoh</p>
      </div>
      <p className="mt-1 text-small text-ink-muted">{period}</p>

      <table className="mt-4 w-full border-collapse text-small">
        <caption className="sr-only">
          Contoh catatan transaksi {pocket} {period}
        </caption>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={`${row.on}-${row.label}`}
              className="demo-row align-top"
              style={{ "--row": index } as CSSProperties}
            >
              <th
                scope="row"
                className="w-16 py-2 pr-2 text-left font-normal text-ink-muted"
              >
                {row.on}
              </th>
              <td className="py-2 pr-3">
                <span className="block font-semibold">{row.label}</span>
                <span className="mt-0.5 block text-ink-muted">
                  {row.member ? (
                    <span className="mr-1.5 inline-block align-middle">
                      <MemberChip member={row.member} />
                    </span>
                  ) : null}
                  {row.category}
                </span>
              </td>
              <td
                className={`py-2 text-right font-bold tabular-nums whitespace-nowrap ${
                  row.amountMinor > 0 ? "text-emerald" : "text-ink"
                }`}
              >
                {formatRupiah(row.amountMinor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-3 space-y-1 text-small">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-muted">Saldo awal</dt>
          <dd className="font-semibold tabular-nums">
            {formatRupiah(openingMinor)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-muted">Saldo tercatat</dt>
          <dd className="font-bold tabular-nums">
            {formatRupiah(closingMinor)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
