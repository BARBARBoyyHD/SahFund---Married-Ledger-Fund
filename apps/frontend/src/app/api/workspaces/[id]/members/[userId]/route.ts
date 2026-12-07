import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { logFailure, logRoute, unavailable } from "@/lib/http";
import { membershipForApi } from "@/lib/membership";
import { WORKSPACE_MESSAGE } from "@/lib/workspace/messages";
import { removeMember } from "@/lib/workspace/workspace-mutations";

const ROUTE = "DELETE /api/workspaces/[id]/members/[userId]";

/**
 * US-07 (owner): remove the partner's membership row. Owner-only at the boundary; the
 * deletion itself is workspace-scoped and carries `role = 'member'`, so the owner row
 * can never be deleted whatever the URL names. One statement — there is nothing else to
 * keep in sync. The invite code is NOT rotated (owner can do that in the Undang panel).
 *
 * `transactions.memberId` references `members.userId` with ON DELETE SET NULL and D1
 * always enforces foreign keys, so the kicked member's rows survive with no attribution;
 * the ledger already renders a null member as "Tanpa anggota".
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  const { id, userId } = await params;

  const access = await membershipForApi(id);
  if (!access.ok) return access.response;

  if (access.role !== "owner") {
    logRoute(ROUTE, 403, id);
    return NextResponse.json({ message: WORKSPACE_MESSAGE.ownerOnly }, { status: 403 });
  }

  try {
    const removed = await removeMember(getDb(), id, userId);
    if (!removed) {
      logRoute(ROUTE, 404, id);
      return NextResponse.json({ message: WORKSPACE_MESSAGE.memberNotFound }, { status: 404 });
    }

    logRoute(ROUTE, 200, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    logFailure(ROUTE, error);
    return unavailable();
  }
}
