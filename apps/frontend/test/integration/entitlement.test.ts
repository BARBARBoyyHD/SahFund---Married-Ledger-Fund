import assert from "node:assert/strict";
import { register } from "node:module";
import { after, before, it } from "node:test";
import { eq } from "drizzle-orm";

import { addUser, startD1 } from "../helpers/d1.ts";
import { entitlementGrants, transactions, workspaces } from "../../src/lib/db/schema.ts";
import { grantEntitlement } from "../../src/lib/entitlement/grant.ts";
import { exportGate } from "../../src/lib/entitlement/gate.ts";
import { ENTITLEMENT_MESSAGE } from "../../src/lib/entitlement/messages.ts";
import { EXPORT_HEADER, readExportRows, transactionsToCsv } from "../../src/lib/ledger/export.ts";

// Lets one test call the real export route with the local D1 client and a fixed member
// (see test/helpers/route-loader.mjs).
register(new URL("../helpers/route-loader.mjs", import.meta.url).href, import.meta.url);

// `connection()` is a Next rendering hint that throws outside a request scope, so the
// export route can only be called from `node:test` with it stubbed. Everything else in
// `next/server` is the real module.
const NEXT_SERVER_STUB = `data:text/javascript,${encodeURIComponent(`
export async function resolve(specifier, context, nextResolve) {
  if (specifier !== "next/server") return nextResolve(specifier, context);
  const real = await nextResolve("next/server.js", context);
  const body =
    "export * from " + JSON.stringify(real.url) + ";\\nexport async function connection() {}";
  return { url: "data:text/javascript," + encodeURIComponent(body), shortCircuit: true };
}
`)}`;
register(NEXT_SERVER_STUB, import.meta.url);

// Payment is off by default while the gateway is undecided (B-3, see
// docs/projects/NOTE-payment-disabled.md); these tests cover the enforced rules, so
// they opt in before any gate call. Each test file runs in its own process.
process.env.PAYMENT_ENABLED = "1";

/**
 * Entitlement against real SQLite (US-37, US-38): the grant is idempotent per order on
 * the unique index, a free workspace's export is locked, and the export itself is one
 * workspace-scoped read.
 */

let h: Awaited<ReturnType<typeof startD1>>;

before(async () => {
  h = await startD1();
});

after(async () => {
  await h.dispose();
});

async function makeWorkspace(id: string, ownerId: string) {
  await addUser(h.binding, ownerId);
  await h.db.insert(workspaces).values({ id, ownerId, name: id, inviteCode: `INV-${id}` });
}

it("grants once per order id — a duplicate is a no-op (US-37)", async () => {
  await makeWorkspace("ws-grant", "u-grant");

  assert.deepEqual(await grantEntitlement(h.db, { workspaceId: "ws-grant", orderId: "order-1" }), {
    ok: true,
    alreadyGranted: false,
  });
  assert.deepEqual(await grantEntitlement(h.db, { workspaceId: "ws-grant", orderId: "order-1" }), {
    ok: true,
    alreadyGranted: true,
  });

  const rows = await h.db
    .select()
    .from(entitlementGrants)
    .where(eq(entitlementGrants.orderId, "order-1"));
  assert.equal(rows.length, 1, "a retried grant never writes a second row");
  assert.equal(rows[0].workspaceId, "ws-grant");
});

it("a free workspace's export is locked with the unlock message (US-38)", async () => {
  await makeWorkspace("ws-free", "u-free");

  assert.deepEqual(await exportGate(h.db, "ws-free"), {
    ok: false,
    message: ENTITLEMENT_MESSAGE.locked,
  });
  assert.match(ENTITLEMENT_MESSAGE.locked, /Sekali bayar Rp 49\.000/);
  assert.match(ENTITLEMENT_MESSAGE.locked, /membuka ekspor/);
});

it("a grant unlocks export (US-37/US-38)", async () => {
  await makeWorkspace("ws-paid", "u-paid");

  assert.deepEqual(await exportGate(h.db, "ws-paid"), {
    ok: false,
    message: ENTITLEMENT_MESSAGE.locked,
  });

  await grantEntitlement(h.db, { workspaceId: "ws-paid", orderId: "order-paid" });

  assert.deepEqual(await exportGate(h.db, "ws-paid"), { ok: true });
});

it("a paid export contains only that workspace's rows, in machine-readable form (US-38)", async () => {
  await makeWorkspace("ws-exp-a", "u-exp-a");
  await makeWorkspace("ws-exp-b", "u-exp-b");

  await h.db.batch([
    h.db.insert(transactions).values({
      id: "tx-a-1",
      workspaceId: "ws-exp-a",
      occurredOn: "2026-11-01",
      description: 'Katering "Ayu", gedung',
      amountMinor: BigInt(-2_500_000),
      balanceMinor: BigInt(7_500_000),
      direction: "out",
      source: "jago",
      dedupeHash: "hash-a-1",
      ref: "REF-1",
    }),
    h.db.insert(transactions).values({
      id: "tx-a-2",
      workspaceId: "ws-exp-a",
      occurredOn: "2026-11-02",
      description: "Transfer masukan",
      amountMinor: BigInt(1_000_000),
      balanceMinor: BigInt(8_500_000),
      direction: "in",
      source: "jago",
      dedupeHash: "hash-a-2",
    }),
    h.db.insert(transactions).values({
      id: "tx-b-1",
      workspaceId: "ws-exp-b",
      occurredOn: "2026-11-03",
      description: "Milik B",
      amountMinor: BigInt(-500_000),
      balanceMinor: BigInt(500_000),
      direction: "out",
      source: "jago",
      dedupeHash: "hash-b-1",
    }),
  ]);

  const rows = await readExportRows(h.db, "ws-exp-a");
  assert.deepEqual(
    rows.map((row) => row.description),
    ["Katering \"Ayu\", gedung", "Transfer masukan"],
    "only workspace A's rows, in date order",
  );

  const csv = transactionsToCsv(rows);
  const lines = csv.trimEnd().split("\n");
  assert.equal(lines[0], EXPORT_HEADER);
  assert.equal(lines.length, 3, "header + two rows, no header row from another workspace");
  assert.match(csv, /2026-11-01,"Katering ""Ayu"", gedung",-2500000,7500000,out,REF-1/);
  assert.match(csv, /2026-11-02,Transfer masukan,1000000,8500000,in,/);
  assert.doesNotMatch(csv, /Milik B/, "another workspace's row never reaches the file");
});

it("a free workspace's export route answers 403 with the unlock message (US-38)", async () => {
  await makeWorkspace("ws-http", "u-ent-http");

  const globals = globalThis as typeof globalThis & {
    __routeDb?: unknown;
    __routeUserId?: string;
  };
  globals.__routeDb = h.db;
  globals.__routeUserId = "u-ent-http";

  const { GET } = await import("../../src/app/api/workspaces/[id]/export/route.ts");

  const response = await GET(
    new Request("https://sahfund.test/api/workspaces/ws-http/export"),
    { params: Promise.resolve({ id: "ws-http" }) },
  );

  // The gate refuses before a single row is read: the body is the message, not a CSV.
  assert.equal(response.status, 403, "a free workspace's export is refused, not served");
  assert.deepEqual(await response.json(), { message: ENTITLEMENT_MESSAGE.locked });

  const grants = await h.db
    .select({ id: entitlementGrants.id })
    .from(entitlementGrants)
    .where(eq(entitlementGrants.workspaceId, "ws-http"));
  assert.equal(grants.length, 0, "the refused export wrote nothing");
});
