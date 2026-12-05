import assert from "node:assert/strict";
import { test } from "node:test";
import { Transactions } from "../../app/lib/transactions.ts";
import type { TransactionDependencies } from "../../app/lib/transactions.ts";
import { WalletError } from "../../app/lib/wallet.ts";

const alice = "g125em6arxsnj49vx35f0n0z34putv5ty3376fg5";
const bob = "g1juz2yxmdsa6audkp6ep9vfv80c8p5u76e03vvh";
const hash = "AB".repeat(32), otherHash = "CD".repeat(32);
const action = { name: "BuyListing" as const, listing: "1", price: "36000000" };
const pending = (id = "saved", owner = alice, tx = hash) => ({ id, account: owner, hash: tx,
  submittedAt: "2026-12-05T00:00:00Z", label: "Saved buy", state: "pending" as const });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}
function setup(overrides: Partial<TransactionDependencies> = {}) {
  const owner = { address: alice as string | undefined, revision: 1, available: true };
  const dependencies: TransactionDependencies = {
    account: () => owner.address,
    revision: () => owner.revision,
    available: () => owner.available,
    request: async () => hash,
    lookup: async () => ({ status: "confirmed", height: "123" }),
    refresh: async () => {}, wait: async () => {}, ...overrides,
  };
  const transactions = new Transactions(dependencies);
  transactions.start();
  transactions.restore(null);
  return { transactions, owner, dependencies };
}

test("rapid duplicate submissions share one signature request and one confirmation", async () => {
  const signature = deferred<string>();
  let signatures = 0, checks = 0;
  const { transactions } = setup({ request: async () => { signatures++; return signature.promise; },
    lookup: async () => { checks++; return { status: "confirmed", height: "123" }; } });
  const first = transactions.submit(action, "First buy");
  assert.equal(transactions.canSubmit(), false);
  await transactions.submit(action, "Duplicate buy");
  assert.equal(signatures, 1);
  signature.resolve(hash);
  await first;
  assert.equal(checks, 1);
  assert.equal(transactions.snapshot().operations.length, 1);
  assert.equal(transactions.snapshot().operations[0].state, "confirmed");
  assert.equal(transactions.canSubmit(), true);
});

test("restored pending requests block their owner and resolving one cannot unlock another", async () => {
  const { transactions, owner } = setup();
  transactions.restore(JSON.stringify([pending(), pending("two", alice, otherHash)]));
  assert.equal(transactions.canSubmit(), false);
  await transactions.confirm(hash);
  assert.equal(transactions.snapshot().operations.find((row) => row.id === "saved")?.state, "confirmed");
  assert.equal(transactions.canSubmit(), false);
  owner.address = bob; owner.revision++;
  assert.equal(transactions.canSubmit(), true);
  await transactions.confirm(otherHash);
  assert.equal(transactions.snapshot().operations.find((row) => row.id === "two")?.state, "pending");
  owner.address = alice; owner.revision++;
  await transactions.confirm(otherHash);
  assert.equal(transactions.canSubmit(), true);
});

test("an old confirmation control cannot overwrite a new wallet's signature request", async () => {
  const signature = deferred<string>();
  let checks = 0;
  const { transactions, owner } = setup({ request: async () => signature.promise,
    lookup: async () => { checks++; return { status: "confirmed", height: "123" }; } });
  transactions.restore(JSON.stringify([pending()]));
  owner.address = bob; owner.revision++;
  const submission = transactions.submit(action, "Bob buy");
  await transactions.confirm(hash);
  assert.equal(checks, 0);
  assert.equal(transactions.snapshot().operations.find((row) => row.account === bob)?.state, "signature");
  signature.resolve(otherHash);
  await submission;
  const rows = transactions.snapshot().operations;
  assert.equal(rows.find((row) => row.id === "saved")?.state, "pending");
  assert.equal(rows.find((row) => row.account === bob)?.hash, otherHash);
  assert.equal(rows.find((row) => row.account === bob)?.state, "confirmed");
  assert.equal(checks, 1);
});

test("a signature completed after an account switch stays owned by the original wallet", async () => {
  const signature = deferred<string>();
  let checks = 0;
  const { transactions, owner } = setup({ request: async () => signature.promise,
    lookup: async () => { checks++; return { status: "confirmed", height: "123" }; } });
  const submission = transactions.submit(action, "Alice buy");
  owner.address = bob; owner.revision++;
  signature.resolve(hash);
  await submission;
  assert.equal(checks, 0);
  assert.equal(transactions.snapshot().operations[0].account, alice);
  assert.equal(transactions.snapshot().operations[0].state, "pending");
  assert.equal(transactions.canSubmit(), true, "Alice's pending transaction must not strand Bob's wallet");
  owner.address = alice; owner.revision++;
  assert.equal(transactions.canSubmit(), false);
});

test("confirmation finishing after an account change updates only its captured request", async () => {
  const lookup = deferred<{ status: "confirmed"; height: string }>();
  let refreshes = 0;
  const { transactions, owner } = setup({ lookup: () => lookup.promise, refresh: async () => { refreshes++; } });
  transactions.restore(JSON.stringify([pending(), pending("bob", bob, otherHash)]));
  const confirmation = transactions.confirm(hash);
  owner.address = bob; owner.revision++;
  lookup.resolve({ status: "confirmed", height: "123" });
  await confirmation;
  assert.equal(transactions.snapshot().operations.find((row) => row.account === alice)?.state, "confirmed");
  assert.equal(transactions.snapshot().operations.find((row) => row.account === bob)?.state, "pending");
  assert.equal(refreshes, 0, "old confirmation must not replace the current wallet's chain reads");
});

test("RPC outages and exhausted polling preserve the submission lock", async () => {
  let checks = 0;
  const { transactions, dependencies } = setup({ lookup: async () => { checks++; throw new Error("offline"); } });
  await transactions.submit(action, "Buy");
  assert.equal(transactions.snapshot().operations[0].state, "pending");
  assert.match(transactions.snapshot().operations[0].error!, /offline/);
  assert.equal(transactions.canSubmit(), false);
  dependencies.lookup = async () => { checks++; return { status: "pending" }; };
  await transactions.confirm(hash);
  assert.equal(checks, 41);
  assert.equal(transactions.canSubmit(), false);
  assert.equal(transactions.snapshot().checking, false);
});

test("a failed refresh cannot revert chain-confirmed execution to pending", async () => {
  const { transactions } = setup({ refresh: async () => { throw new Error("refresh failed"); } });
  await transactions.submit(action, "Buy");
  assert.equal(transactions.snapshot().operations[0].state, "confirmed");
  assert.equal(transactions.canSubmit(), true);
});

test("rejection and failed execution release locks but never report success", async () => {
  const rejected = setup({ request: async () => { throw new WalletError("Denied", true); } }).transactions;
  await rejected.submit(action, "Rejected buy");
  assert.equal(rejected.snapshot().operations[0].state, "rejected");
  assert.equal(rejected.canSubmit(), true);
  const failed = setup({ lookup: async () => ({ status: "failed", height: "123", log: "listing not active" }) }).transactions;
  await failed.submit(action, "Stale listing");
  assert.equal(failed.snapshot().operations[0].state, "failed");
  assert.match(failed.snapshot().operations[0].error!, /not active/);
  assert.equal(failed.canSubmit(), true);
});

test("corrupt stored requests are ignored and duplicate hashes are normalized", async () => {
  const { transactions } = setup();
  transactions.restore(JSON.stringify([pending(), pending("same", alice, hash.toLowerCase()), { ...pending("bad"), hash: "bad" }, { ...pending("final"), state: "confirmed" }]));
  assert.equal(transactions.snapshot().operations.length, 1);
  await transactions.confirm(otherHash);
  assert.equal(transactions.snapshot().operations[0].state, "pending");
  transactions.restore("malformed JSON");
  assert.equal(transactions.snapshot().restored, true);
});

test("chain reads and a mounted session are required before a submission", async () => {
  const { transactions, owner } = setup();
  owner.available = false;
  await transactions.submit(action, "Offline buy");
  assert.equal(transactions.snapshot().operations.length, 0);
  owner.available = true;
  transactions.stop();
  await transactions.submit(action, "Unmounted buy");
  assert.equal(transactions.snapshot().operations.length, 0);
});

test("changing account revisions stops pending polling without blocking a different wallet", async () => {
  let checks = 0;
  const { transactions, owner } = setup({
    lookup: async () => { checks++; return { status: "pending" }; },
    wait: async () => { owner.address = bob; owner.revision++; },
  });
  await transactions.submit(action, "Alice buy");
  assert.equal(checks, 1);
  assert.equal(transactions.snapshot().operations[0].account, alice);
  assert.equal(transactions.snapshot().operations[0].state, "pending");
  assert.equal(transactions.snapshot().checking, false);
  assert.equal(transactions.canSubmit(), true);
});

test("an unmounted confirmation cannot overwrite restored state after remount", async () => {
  const lookup = deferred<{ status: "confirmed"; height: string }>();
  const { transactions, dependencies } = setup({ lookup: () => lookup.promise });
  transactions.restore(JSON.stringify([pending()]));
  const oldConfirmation = transactions.confirm(hash);
  transactions.stop();
  transactions.start();
  transactions.restore(JSON.stringify([pending()]));
  lookup.resolve({ status: "confirmed", height: "123" });
  await oldConfirmation;
  assert.equal(transactions.snapshot().operations[0].state, "pending");
  assert.equal(transactions.canSubmit(), false);
  dependencies.lookup = async () => ({ status: "confirmed", height: "124" });
  await transactions.confirm(hash);
  assert.equal(transactions.snapshot().operations[0].height, "124");
  assert.equal(transactions.canSubmit(), true);
});
