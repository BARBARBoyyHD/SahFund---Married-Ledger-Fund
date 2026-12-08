import { formatRupiah, rupiahToMinor } from "../../core/money.ts";

/**
 * Entitlement copy in Bahasa Indonesia, imported by the export gate and rendered
 * verbatim by the UI (AGENTS §6). One constant, so every refusal reads the same
 * (US-38). The price goes through `money.ts` like every other figure (AGENTS §7) —
 * never a hand-typed grouping.
 */
const INTRO_PRICE = formatRupiah(rupiahToMinor(49_000));

export const ENTITLEMENT_MESSAGE = {
  /** The lock: a one-time purchase unlocks export for this workspace. */
  locked: `Ekspor terkunci. Sekali bayar ${INTRO_PRICE} untuk workspace ini membuka ekspor. Catatan yang sudah ada tetap bisa Anda lihat.`,
  /** The grant endpoint with the switch off (B-3): purchasable later, no unlock now. */
  paymentDisabled: "Pembelian belum tersedia untuk sementara.",
} as const;
