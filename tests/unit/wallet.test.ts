import assert from "node:assert/strict";
import { test } from "node:test";
import type { Adena, Action } from "../../app/lib/wallet.ts";

process.env.NEXT_PUBLIC_GNO_CHAIN_ID = "onyx-1";
process.env.NEXT_PUBLIC_GNO_RPC_URL = "https://rpc.onyx.testnets.gno.land";
process.env.NEXT_PUBLIC_GNO_REALM_PATH = "gno.land/r/test/exitmarket";
const { connectWallet, getAccount, requestTransaction, createCall, transactionHash, unwrap, WalletError } = await import("../../app/lib/wallet.ts");
const address = "g125em6arxsnj49vx35f0n0z34putv5ty3376fg5";
const hash = "ab".repeat(32);
const success = <T>(data: T) => ({ status: "success", code: 0, message: "", data });
function wallet(overrides: Partial<Adena> = {}): Adena {
  return {
    AddEstablish: async () => success({}),
    GetAccount: async () => success({ address, chainId: "onyx-1" }),
    DoContract: async () => success({ hash }),
    ...overrides,
  };
}

test("wallet rejects wrong networks and invalid accounts before requesting a signature", async () => {
  let signatures = 0;
  for (const account of [{ address, chainId: "other-network" }, { address: "invalid", chainId: "onyx-1" }]) {
    const api = wallet({ GetAccount: async () => success(account), DoContract: async () => { signatures++; return success({ hash }); } });
    await assert.rejects(requestTransaction(api, address, { name: "Redeem", claim: "1" }), WalletError);
  }
  assert.equal(signatures, 0);
});

test("account changes and a disconnected wallet cannot sign stale page actions", async () => {
  let signatures = 0;
  const api = wallet({ DoContract: async () => { signatures++; return success({ hash }); } });
  await assert.rejects(requestTransaction(api, "g1juz2yxmdsa6audkp6ep9vfv80c8p5u76e03vvh", { name: "Redeem", claim: "1" }), /account changed/);
  await assert.rejects(getAccount(wallet({ GetAccount: async () => ({ status: "failure", code: 1, message: "Wallet disconnected", data: { address, chainId: "onyx-1" } }) })), /disconnected/);
  assert.equal(signatures, 0);
});

test("restores an authorized connection by reading and validating the current account", async () => {
  const api = wallet({ AddEstablish: async () => ({ status: "failure", code: 4001, type: "ALREADY_CONNECTED", message: "Already connected", data: {} }) });
  assert.equal((await connectWallet(api)).address, address);
  api.GetAccount = async () => success({ address, chainId: "wrong" });
  await assert.rejects(connectWallet(api), /Switch Adena/);
});

test("rejected signatures stay rejected and malformed hashes never become confirmed requests", async () => {
  await assert.rejects(requestTransaction(wallet({ DoContract: async () => ({ status: "failure", code: 1, type: "REJECTED", message: "User denied signing", data: { hash: "" } }) }), address, { name: "Redeem", claim: "1" }), (error: unknown) => error instanceof WalletError && error.rejected);
  await assert.rejects(requestTransaction(wallet({ DoContract: async () => success({ hash: "bad" }) }), address, { name: "Redeem", claim: "1" }), /invalid transaction hash/);
  assert.throws(() => unwrap({ code: 9, status: "success", message: "Execution error", data: {} }), WalletError);
  assert.equal(await requestTransaction(wallet(), address, { name: "Redeem", claim: "1" }), hash.toUpperCase());
  assert.equal(transactionHash(Buffer.from(hash, "hex").toString("base64")).hex, hash.toUpperCase());
});

test("all wallet calls preserve integer ugnot and attach payment only when required", () => {
  const cases: [Action, string[], string][] = [
    [{ name: "CreateLock", amount: "9007199254740993", maturity: "2000000000" }, ["2000000000"], "9007199254740993ugnot"],
    [{ name: "CreateListing", claim: "1", amount: "40000000", price: "36000000" }, ["1", "40000000", "36000000"], ""],
    [{ name: "BuyListing", listing: "1", price: "36000000" }, ["1"], "36000000ugnot"],
    [{ name: "CancelListing", listing: "1" }, ["1"], ""],
    [{ name: "ExpireListing", listing: "1" }, ["1"], ""],
    [{ name: "Redeem", claim: "1" }, ["1"], ""],
  ];
  for (const [action, args, send] of cases) {
    const call = createCall(address, action);
    assert.deepEqual(call.value.args, args);
    assert.equal(call.value.send, send);
    assert.equal(call.value.caller, address);
    assert.equal(call.value.pkg_path, process.env.NEXT_PUBLIC_GNO_REALM_PATH);
    assert.equal(call.value.func, action.name);
  }
  for (const value of ["0", "-1", "0.1", "9223372036854775808", "1); panic(1)"]) {
    assert.throws(() => createCall(address, { name: "BuyListing", listing: value, price: "1" }));
    assert.throws(() => createCall(address, { name: "CreateLock", amount: value, maturity: "2000000000" }));
  }
});

test("an account/network event during GetAccount aborts the stale signature request", async () => {
  let resolve!: (result: ReturnType<typeof success<{ address: string; chainId: string }>>) => void;
  const response = new Promise<ReturnType<typeof success<{ address: string; chainId: string }>>>((complete) => { resolve = complete; });
  let current = true, signatures = 0;
  const api = wallet({ GetAccount: () => response, DoContract: async () => { signatures++; return success({ hash }); } });
  const request = requestTransaction(api, address, { name: "Redeem", claim: "1" }, () => current);
  current = false;
  resolve(success({ address, chainId: "onyx-1" }));
  await assert.rejects(request, /account changed/);
  assert.equal(signatures, 0);
});

test("negative discounts are rejected before requesting a wallet signature", async () => {
  let signatures = 0;
  const api = wallet({ DoContract: async () => { signatures++; return success({ hash }); } });
  for (const [amount, price] of [["50000000", "55000000"], ["9007199254740992", "9007199254740993"]]) {
    await assert.rejects(requestTransaction(api, address, { name: "CreateListing", claim: "1", amount, price }), /cannot exceed/);
  }
  assert.equal(signatures, 0);
  assert.doesNotThrow(() => createCall(address, { name: "CreateListing", claim: "1", amount: "50000000", price: "50000000" }));
});
