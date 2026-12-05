import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeActivity, unresolvedActivity } from "../../app/lib/activity.ts";
import type { ActivityOperation } from "../../types/activity.ts";

process.env.NEXT_PUBLIC_GNO_CHAIN_ID = "onyx-1";
process.env.NEXT_PUBLIC_GNO_RPC_URL = "https://rpc.onyx.testnets.gno.land";
process.env.NEXT_PUBLIC_GNO_REALM_PATH = "gno.land/r/test/exitmarket";
const { history } = await import("../../backend/history.ts");
const { handleChainRequest } = await import("../../backend/handler.ts");
const account = "g1f2wn5rtnpk9gwfq4mnchd9ma9cpufywu8x6reu";
const realm = process.env.NEXT_PUBLIC_GNO_REALM_PATH;
const submittedAt = "2026-12-04T10:00:00Z";
const block = { height: 100, time: submittedAt, chain_id: "onyx-1" };

test("restored pending requests block only their owner until every outcome is checked", () => {
  const pending: ActivityOperation = { id: "one", account, submittedAt, label: "Buy listing", state: "pending", hash: "ab".repeat(32) };
  const restored: ActivityOperation[] = JSON.parse(JSON.stringify([pending, { ...pending, id: "two", hash: "cd".repeat(32) }]));
  assert.equal(unresolvedActivity(restored, account).length, 2);
  assert.equal(unresolvedActivity(restored, "different-wallet").length, 0);
  const firstConfirmed = mergeActivity(restored, [{ ...pending, state: "confirmed" }]);
  assert.deepEqual(unresolvedActivity(firstConfirmed, account).map((item) => item.id), ["two"]);
  const allResolved = mergeActivity(firstConfirmed, [{ ...restored[1], state: "failed" }]);
  assert.equal(unresolvedActivity(allResolved, account).length, 0);
  assert.equal(unresolvedActivity([{ ...pending, hash: undefined, state: "signature" }], account).length, 1);
  assert.equal(unresolvedActivity([{ ...pending, hash: undefined, state: "rejected" }], account).length, 0);
});

function row(index: number, caller = account, success = true) {
  return {
    hash: Buffer.alloc(32, index + 1).toString("base64"),
    block_height: 100, index, success,
    messages: [{ value: { caller, pkg_path: realm, func: "CreateLock" } }],
    response: { log: "execution failed", error: "", events: [] as { type: string; pkg_path: string; attrs: { key: string; value: string }[] }[] },
  };
}

test("deduplicates hashes and gives chain inclusion precedence over pending requests", () => {
  const pending: ActivityOperation = { id: "request", account, submittedAt, label: "Create lock", state: "pending", hash: "ab".repeat(32) };
  const confirmed: ActivityOperation = { ...pending, id: "chain", state: "confirmed", hash: pending.hash!.toUpperCase(), height: "100" };
  assert.deepEqual(mergeActivity([pending], [confirmed]), [confirmed]);
  assert.deepEqual(mergeActivity([confirmed], [pending]), [confirmed]);
  assert.equal(mergeActivity([{ ...pending, id: "rejected", hash: undefined, state: "rejected" }], [confirmed]).length, 2);
});

test("queries contract calls using the indexer's exec label", async (t) => {
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    const request = JSON.parse(String(init.body));
    if (request.query.includes("WalletHistory")) {
      // The live indexer uses "exec"; the wallet's "/vm.m_call" matches no rows.
      const where = JSON.stringify(request.variables.where);
      const matchesCallType = /"typeUrl":\{"eq":"exec"\}/.test(where);
      return Response.json({ data: { getTransactions: matchesCallType ? [row(0)] : null } });
    }
    return Response.json({ data: { getBlocks: [block] } });
  });
  const response = await handleChainRequest(new URLSearchParams({ history: "1", account }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.operations.length, 1);
  assert.equal(result.operations[0].label, "Create lock");
});

test("returns empty history for the indexer's null result through the API", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    calls.push(JSON.parse(String(init.body)).query);
    return Response.json({ data: { getTransactions: null } });
  });
  const response = await handleChainRequest(new URLSearchParams({ history: "1", account }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { operations: [], nextCursor: null });
  assert.equal(calls.length, 1, "Empty history should not request block timestamps");
});

test("still rejects malformed results and GraphQL failures containing null", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async () => Response.json({ data: {} }));
  await assert.rejects(history(account, null), /Invalid transaction history response/);
  mocked.mock.mockImplementation(async () => Response.json({
    data: { getTransactions: null }, errors: [{ message: "Indexer unavailable" }],
  }));
  await assert.rejects(history(account, null), /Indexer unavailable/);
});

test("maps outgoing, incoming sales and failed history, dropping unrelated or undecoded rows", async (t) => {
  const incoming = row(2, "another-wallet");
  incoming.messages[0].value.func = "BuyListing";
  incoming.response.events = [{ type: "ClaimSold", pkg_path: realm, attrs: [{ key: "seller", value: account }] }];
  const unrelated = row(3, "another-wallet");
  const undecoded = { ...row(4), messages: [{ value: {} }] };
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    const request = JSON.parse(String(init.body));
    return Response.json({ data: request.query.includes("WalletHistory")
      ? { getTransactions: [undecoded, unrelated, incoming, row(1, account, false), row(0)] }
      : { getBlocks: [block] } });
  });
  const result = await history(account, null);
  assert.deepEqual(result.operations.map((item) => [item.label, item.state]), [
    ["Claim sold", "confirmed"], ["Create lock", "failed"], ["Create lock", "confirmed"],
  ]);
  assert.equal(result.operations[1].error, "execution failed");
  assert.equal(result.operations[0].submittedAt, submittedAt);
  assert.match(result.operations[0].hash!, /^[A-F0-9]{64}$/);
});

test("paginates within the same block without dropping the remaining transactions", async (t) => {
  const requests: { variables: { where: unknown } }[] = [];
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    const request = JSON.parse(String(init.body));
    if (!request.query.includes("WalletHistory")) return Response.json({ data: { getBlocks: [block] } });
    requests.push(request);
    return Response.json({ data: { getTransactions: requests.length === 1
      ? Array.from({ length: 26 }, (_, index) => row(26 - index)) : [row(1), row(0)] } });
  });
  const first = await history(account, null);
  assert.equal(first.nextCursor, "100:2");
  const second = await history(account, first.nextCursor);
  assert.equal(second.nextCursor, null);
  assert.equal(mergeActivity(first.operations, second.operations).length, 27);
  assert.match(JSON.stringify(requests[1].variables.where), /"index":\{"lt":2\}/);
});

test("keeps a continuation cursor when indexer false positives fill a page", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: {
    getTransactions: Array.from({ length: 26 }, (_, index) => row(26 - index, "another-wallet")),
  } }));
  const result = await history(account, null);
  assert.deepEqual(result.operations, []);
  assert.equal(result.nextCursor, "100:2");
});

test("reports indexer errors and refuses history from a different chain", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async (_input: unknown, _init: RequestInit = {}) => Response.json({ errors: [{ message: "Indexer unavailable" }] }));
  await assert.rejects(history(account, null), /Indexer unavailable/);
  mocked.mock.mockImplementation(async (_input: unknown, init: RequestInit = {}) => {
    const request = JSON.parse(String(init.body));
    return Response.json({ data: request.query.includes("WalletHistory")
      ? { getTransactions: [row(0)] } : { getBlocks: [{ ...block, chain_id: "another-chain" }] } });
  });
  await assert.rejects(history(account, null), /network mismatch/);
});

test("validates history addresses and cursors before making network calls", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected network request"); });
  for (const query of ["history=1", "history=1&account=invalid", `history=1&account=${account}&before=invalid`]) {
    assert.equal((await handleChainRequest(new URLSearchParams(query))).status, 400);
  }
  await assert.rejects(history(account, "2147483648:1"), /Invalid history cursor/);
});
