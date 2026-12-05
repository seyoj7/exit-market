import "server-only";

import { chain, validateConfig } from "./config.ts";
import { executionSucceeded, transactionHash } from "./values.ts";
import type { Snapshot } from "../types/chain.ts";
import {
  bankBalance,
  blockTime,
  claimsPage,
  integer,
  listingsPage,
  record,
} from "./validation.ts";

class RpcError extends Error {
  rpcData: string;
  constructor(message: string, data = "") {
    super(message);
    this.rpcData = data;
  }
}

async function rpc<T>(
  method: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  validateConfig();
  const response = await fetch(chain.rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw new Error(`Testnet RPC returned HTTP ${response.status}.`);
  const body = await response.json();
  if (!record(body)) throw new Error("Invalid RPC response.");
  if (body.error) {
    const error = record(body.error) ? body.error : {};
    throw new RpcError(
      typeof error.message === "string" ? error.message : "RPC request failed",
      String(error.data ?? ""),
    );
  }
  if (!body.result) throw new Error("Testnet RPC returned no result.");
  return body.result as T;
}

export async function network() {
  const result = await rpc<{
    node_info: { network: string };
    sync_info: {
      latest_block_height: string;
      latest_block_time: string;
      catching_up: boolean;
    };
  }>("status");
  if (result.node_info.network !== chain.id)
    throw new Error(`RPC network mismatch: expected ${chain.id}.`);
  if (result.sync_info.catching_up)
    throw new Error("Testnet RPC is still syncing. Try again later.");
  if (
    result.sync_info.catching_up !== false ||
    !integer(result.sync_info.latest_block_height, true) ||
    !blockTime(result.sync_info.latest_block_time)
  )
    throw new Error("Invalid testnet block information.");
  return result.sync_info;
}

async function query(path: string, data: string, height: string) {
  const result = await rpc<{
    response: Record<string, unknown>;
  }>("abci_query", {
    path,
    data: Buffer.from(data).toString("base64"),
    height,
    prove: false,
  });
  const base = (result.response.ResponseBase ?? result.response) as Record<
    string,
    unknown
  >;
  if (!executionSucceeded(result.response))
    throw new Error(String(base.Log || base.log || "The chain query failed."));
  const encoded = base.Data ?? base.data;
  if (typeof encoded !== "string")
    throw new Error("Chain query returned no data.");
  return Buffer.from(encoded, "base64").toString("utf8");
}

export function decodeStringResult(json: string): string {
  const parsed = JSON.parse(json);
  const results = Array.isArray(parsed)
    ? parsed
    : record(parsed)
      ? parsed.results
      : undefined;
  if (!Array.isArray(results))
    throw new Error("Unexpected realm query response.");
  const value = results[0]?.V;
  if (
    results.length !== 1 ||
    value?.["@type"] !== "/gno.StringValue" ||
    typeof value.value !== "string"
  )
    throw new Error("Unexpected realm query response.");
  return value.value;
}

// These fixed read-only expressions adapt the deployed realm's existing value
// queries. All numeric fields are serialized as strings, preserving int64 values.
// No user-provided Gno source is accepted by the server route.
export function pageExpression(kind: "claims" | "listings", cursor: string) {
  if (!integer(cursor)) throw new Error("Invalid page cursor.");
  const fields =
    kind === "claims"
      ? {
          id: "idString(c.ID)",
          position: "idString(c.PositionID)",
          owner: "c.Owner.String()",
          amount: "idString(c.RemainingAmount)",
          reserved: "idString(c.ReservedAmount)",
          maturity: "idString(GetPosition(c.PositionID).Maturity)",
          status: "c.Status",
        }
      : {
          id: "idString(c.ID)",
          claim: "idString(c.ClaimID)",
          seller: "c.Seller.String()",
          amount: "idString(c.Amount)",
          price: "idString(c.Price)",
          maturity: "idString(c.Maturity)",
          status: "c.Status",
        };
  const parts = Object.entries(fields).map(
    ([key, expression]) =>
      `${JSON.stringify(`"${key}":"`)} + ${expression} + ${JSON.stringify('"')}`,
  );
  const row = `${JSON.stringify("{")} + ${parts.join(` + ${JSON.stringify(",")} + `)} + ${JSON.stringify("}")}`;
  return `func() string { out := "["; for i, c := range ${kind === "claims" ? "ListClaims" : "GetListings"}(${cursor}, 100) { if i > 0 { out += "," }; out += ${row} }; return out + "]" }()`;
}

export async function snapshot(
  account: string | null,
  claimsCursor: string,
  listingsCursor: string,
): Promise<Snapshot> {
  const claimsExpression = pageExpression("claims", claimsCursor);
  const listingsExpression = pageExpression("listings", listingsCursor);
  const state = await network();
  const height = state.latest_block_height;
  const meta = JSON.parse(await query("vm/qpkgmeta_json", chain.realm, height));
  if (meta.status !== "live")
    throw new Error(
      `Realm is ${meta.status ?? "unavailable"}; transactions are disabled.`,
    );
  const evaluate = async (expr: string) =>
    decodeStringResult(
      await query("vm/qeval_json", `${chain.realm}.${expr}`, height),
    );
  const [claimsRaw, listingsRaw, principal, escrow, balanceRaw] =
    await Promise.all([
      evaluate(claimsExpression),
      evaluate(listingsExpression),
      evaluate("idString(OutstandingPrincipal())"),
      evaluate("idString(EscrowBalance())"),
      account
        ? query(`bank/balances/${account}`, "", height)
        : Promise.resolve(null),
    ]);
  const claims = claimsPage(JSON.parse(claimsRaw), claimsCursor);
  const listings = listingsPage(JSON.parse(listingsRaw), listingsCursor);
  if (
    !integer(principal) ||
    !integer(escrow) ||
    BigInt(escrow) < BigInt(principal) ||
    claims.reduce((sum, claim) => sum + BigInt(claim.amount), BigInt(0)) >
      BigInt(principal)
  )
    throw new Error("Invalid realm data.");
  const balance = balanceRaw === null ? null : bankBalance(balanceRaw);
  return {
    height,
    time: state.latest_block_time,
    claims,
    listings,
    principal,
    escrow,
    balance,
    claimsCursor,
    listingsCursor,
  };
}

export async function transaction(hash: string) {
  const requested = transactionHash(hash);
  await network();
  try {
    const result = await rpc<{
      height: string;
      hash: string;
      tx_result: Record<string, unknown>;
    }>("tx", { hash: requested.base64, prove: false });
    if (!record(result.tx_result) || !integer(result.height, true))
      throw new Error("Invalid transaction inclusion response.");
    if (transactionHash(result.hash).hex !== requested.hex)
      throw new Error("RPC returned a different transaction hash.");
    const execution = (result.tx_result.ResponseBase ??
      result.tx_result) as Record<string, unknown>;
    if (!("Error" in execution || "error" in execution || "code" in execution))
      throw new Error("Unrecognized transaction execution response.");
    return {
      status: executionSucceeded(result.tx_result) ? "confirmed" : "failed",
      height: result.height,
      log: String(execution.Log ?? execution.log ?? ""),
    };
  } catch (error) {
    if (
      error instanceof RpcError &&
      /could not find tx result/i.test(`${error.message} ${error.rpcData}`)
    )
      return { status: "pending" };
    throw error;
  }
}
