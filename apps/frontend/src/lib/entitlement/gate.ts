import { eq } from "drizzle-orm";

import type { Db } from "../db/index.ts";
import { entitlementGrants } from "../db/schema.ts";
import { ENTITLEMENT_MESSAGE } from "./messages.ts";
import { paymentEnabled } from "./payment.ts";

/** Allowed, or refused with the one unlock message the UI renders verbatim. */
export type Gate = { ok: true } | { ok: false; message: string };

/**
 * The single entitlement rule (design D1/D2): a workspace is paid when at least one
 * grant row exists. Scoped by workspace, one point lookup on the workspace index.
 */
export async function hasPaidAccess(db: Db, workspaceId: string): Promise<boolean> {
  const [grant] = await db
    .select({ id: entitlementGrants.id })
    .from(entitlementGrants)
    .where(eq(entitlementGrants.workspaceId, workspaceId))
    .limit(1);

  return Boolean(grant);
}

/** US-38: export is paid-only while the switch is on. */
export async function exportGate(db: Db, workspaceId: string): Promise<Gate> {
  // Payment is off until a gateway is chosen (B-3): export is free for now.
  if (!paymentEnabled()) return { ok: true };

  return (await hasPaidAccess(db, workspaceId))
    ? { ok: true }
    : { ok: false, message: ENTITLEMENT_MESSAGE.locked };
}
