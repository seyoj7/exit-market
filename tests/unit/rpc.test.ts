import assert from "node:assert/strict";
import { test } from "node:test";

process.env.NEXT_PUBLIC_GNO_CHAIN_ID = "onyx-1";
process.env.NEXT_PUBLIC_GNO_RPC_URL = "https://rpc.onyx.testnets.gno.land";
process.env.NEXT_PUBLIC_GNO_REALM_PATH = "gno.land/r/test/exitmarket";
const { transaction, pageExpression, network, decodeStringResult, snapshot } = await import("../../backend/rpc.ts");
const { handleChainRequest } = await import("../../backend/handler.ts");
const { executionSucceeded } = await import("../../backend/values.ts");
const hash = "ab".repeat(32);
const status = { node_info: { network: "onyx-1" }, sync_info: { latest_block_height: "123", latest_block_time: "2026-12-05T00:00:00Z", catching_up: false } };

test("confirmation requires inclusion, successful execution and the requested hash", async (t) => {
  let result: Record<string, unknown> = { height: "123", hash: hash.toUpperCase(), tx_result: { code: 0 } };
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    const request = JSON.parse(String(init.body));
    return Response.json({ result: request.method === "status" ? status : result });
  });
  assert.equal((await transaction(hash)).status, "confirmed");
  result = { ...result, tx_result: { ResponseBase: { Error: { message: "stale listing" }, Log: "listing is not active" } } };
  assert.equal((await transaction(hash)).status, "failed");
  result = { ...result, hash: "cd".repeat(32), tx_result: { code: 0 } };
  await assert.rejects(transaction(hash), /different transaction hash/);
  result = { ...result, hash, height: "0" };
  await assert.rejects(transaction(hash), /inclusion/);
  result = { ...result, height: "123", tx_result: {} };
  await assert.rejects(transaction(hash), /Unrecognized/);
});

test("not-found transactions stay pending, while outages surface as errors", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    const { method } = JSON.parse(String(init.body));
    return Response.json(method === "status" ? { result: status } : { error: { message: "could not find tx result" } });
  });
  assert.deepEqual(await transaction(hash), { status: "pending" });
  mocked.mock.mockImplementation(async () => { throw new Error("RPC offline"); });
  const response = await handleChainRequest(new URLSearchParams({ hash }));
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /RPC offline/);
});

test("wrong-network and syncing RPC nodes cannot supply actionable chain state", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async () => Response.json({ result: { ...status, node_info: { network: "mainnet" } } }));
  await assert.rejects(network(), /network mismatch/);
  mocked.mock.mockImplementation(async () => Response.json({ result: { ...status, sync_info: { ...status.sync_info, catching_up: true } } }));
  await assert.rejects(network(), /still syncing/);
  mocked.mock.mockImplementation(async () => new Response("unavailable", { status: 503 }));
  await assert.rejects(network(), /HTTP 503/);
});

test("query cursors cannot inject Gno source or exceed int64 bounds", () => {
  for (const cursor of ["-1", "1.5", "1); panic(1)", "9223372036854775808", ""]) {
    assert.throws(() => pageExpression("claims", cursor), /Invalid page cursor/);
    assert.throws(() => pageExpression("listings", cursor), /Invalid page cursor/);
  }
  assert.match(pageExpression("claims", "9223372036854775807"), /ListClaims\(9223372036854775807, 100\)/);
});

test("unrecognized execution and realm query payloads fail closed", () => {
  assert.equal(executionSucceeded({}), false);
  assert.equal(executionSucceeded({ code: 7 }), false);
  assert.equal(executionSucceeded({ code: 0, error: "execution failed" }), false);
  assert.equal(executionSucceeded({ ResponseBase: { Error: null } }), true);
  for (const payload of ["null", "{}", "[]", '{"results":[{"V":{"@type":"/gno.Int64Value","value":"1"}}]}']) {
    assert.throws(() => decodeStringResult(payload));
  }
});

const account = "g125em6arxsnj49vx35f0n0z34putv5ty3376fg5";
const validClaim = { id: "1", position: "1", owner: account, amount: "100", reserved: "40", maturity: "2000000000", status: "active" };
const validListing = { id: "1", claim: "1", seller: account, amount: "40", price: "36", maturity: "2000000000", status: "active" };
function chainFixture() {
  return { claims: [validClaim] as unknown[], listings: [validListing] as unknown[], principal: "100", escrow: "105", coins: "100000000ugnot" };
}
function chainResponse(request: { method: string; params: Record<string, string> }, fixture: ReturnType<typeof chainFixture>) {
  if (request.method === "status") return { result: status };
  const expression = Buffer.from(request.params.data, "base64").toString("utf8");
  let data: string;
  if (request.params.path === "vm/qpkgmeta_json") data = JSON.stringify({ status: "live" });
  else if (request.params.path.startsWith("bank/balances/")) data = JSON.stringify(fixture.coins);
  else {
    const value = expression.includes("ListClaims(") ? JSON.stringify(fixture.claims)
      : expression.includes("GetListings(") ? JSON.stringify(fixture.listings)
      : expression.includes("OutstandingPrincipal()") ? fixture.principal : fixture.escrow;
    data = JSON.stringify([{ V: { "@type": "/gno.StringValue", value } }]);
  }
  return { result: { response: { ResponseBase: { Error: null, Data: Buffer.from(data).toString("base64") } } } };
}

test("snapshot validates actual records and pins all reads to one block", async (t) => {
  const fixture = chainFixture();
  const heights: string[] = [];
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => {
    const request = JSON.parse(String(init.body));
    if (request.method !== "status") heights.push(request.params.height);
    return Response.json(chainResponse(request, fixture));
  });
  const result = await snapshot(account, "0", "0");
  assert.deepEqual(result.claims, fixture.claims);
  assert.deepEqual(result.listings, fixture.listings);
  assert.equal(result.balance, "100000000");
  assert.equal(result.escrow, "105", "unsolicited surplus must not be rejected as a deficit");
  assert.ok(heights.length > 1 && heights.every((height) => height === "123"));
});

test("malformed claim/listing rows and escrow deficits cannot become actionable snapshots", async (t) => {
  let fixture = chainFixture();
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => Response.json(chainResponse(JSON.parse(String(init.body)), fixture)));
  for (const patch of [
    { amount: 100 }, { amount: "-1" }, { amount: "9223372036854775808" },
    { reserved: "101" }, { owner: "bad" }, { maturity: "0" }, { status: "redeemed" },
  ]) {
    fixture = { ...chainFixture(), claims: [{ ...validClaim, ...patch }] };
    await assert.rejects(snapshot(null, "0", "0"), /Invalid realm/);
  }
  for (const patch of [{ price: "0" }, { amount: "bad" }, { status: "invented" }, { seller: "bad" }]) {
    fixture = { ...chainFixture(), listings: [{ ...validListing, ...patch }] };
    await assert.rejects(snapshot(null, "0", "0"), /Invalid realm/);
  }
  for (const patch of [{ escrow: "99" }, { principal: "99" }, { principal: "-1" }]) {
    fixture = { ...chainFixture(), ...patch };
    await assert.rejects(snapshot(null, "0", "0"), /Invalid realm/);
  }
});

test("oversized, duplicated and nonascending pages are rejected", async (t) => {
  let fixture = chainFixture();
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => Response.json(chainResponse(JSON.parse(String(init.body)), fixture)));
  for (const claims of [[validClaim, validClaim], Array(101).fill(validClaim), [null], [{ ...validClaim, id: "0" }]]) {
    fixture = { ...chainFixture(), claims };
    await assert.rejects(snapshot(null, "0", "0"), /Invalid realm/);
  }
  fixture = chainFixture();
  await assert.rejects(snapshot(null, "1", "0"), /Invalid realm/);
});

test("bad bank balances never silently turn into zero GNOT", async (t) => {
  let fixture = chainFixture();
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit = {}) => Response.json(chainResponse(JSON.parse(String(init.body)), fixture)));
  for (const coins of ["bad", "-1ugnot", "1.5ugnot", "1ugnot,2ugnot", "9223372036854775808ugnot"]) {
    fixture = { ...chainFixture(), coins };
    await assert.rejects(snapshot(account, "0", "0"), /bank balance/);
  }
  for (const [coins, expected] of [["", "0"], ["3other", "0"], ["3/gno.land/r/alice/token:coin,5ugnot", "5"]]) {
    fixture = { ...chainFixture(), coins };
    assert.equal((await snapshot(account, "0", "0")).balance, expected);
  }
});

test("invalid input is rejected before public RPC work", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => { requests++; throw new Error("unexpected RPC call"); });
  const inputs: Record<string, string>[] = [{ claims: "1);panic(1)" }, { listings: "9223372036854775808" }];
  for (const params of inputs) {
    assert.equal((await handleChainRequest(new URLSearchParams(params))).status, 400);
  }
  await assert.rejects(transaction("bad hash"), /Invalid transaction hash/);
  await assert.rejects(snapshot(null, "-1", "0"), /Invalid page cursor/);
  assert.equal(requests, 0);
});

test("missing or malformed block metadata cannot enable chain actions", async (t) => {
  let result: unknown = status;
  t.mock.method(globalThis, "fetch", async () => Response.json({ result }));
  for (const patch of [{ latest_block_height: "0" }, { latest_block_height: 123 }, { latest_block_time: "not a time" }, { catching_up: undefined }]) {
    result = { ...status, sync_info: { ...status.sync_info, ...patch } };
    await assert.rejects(network());
  }
});
