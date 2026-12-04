import "server-only";

import { chain, validateConfig } from "./config.ts";
import { transactionHash } from "./values.ts";
import type { ActivityHistory } from "../types/activity.ts";

const pageSize = 25;
type Event = {
  type: string;
  pkg_path: string;
  attrs: { key: string; value: string }[];
};
type IndexedTransaction = {
  hash: string;
  block_height: number;
  index: number;
  success: boolean;
  messages: { value: { caller?: string; pkg_path?: string; func?: string } }[];
  response: { log: string; error: string; events: Event[] };
};

async function query<T>(
  document: string,
  variables: Record<string, unknown>,
): Promise<T> {
  validateConfig();
  const endpoint = new URL(
    process.env.GNO_INDEXER_URL ||
      "https://indexer.onyx.testnets.gno.land/graphql/query",
  );
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password)
    throw new Error("Configure an HTTPS indexer URL without credentials.");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: document, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(`Transaction history returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.errors?.length || !result.data)
    throw new Error(
      result.errors?.[0]?.message || "Transaction history is unavailable.",
    );
  return result.data as T;
}

const actionLabels: Record<string, string> = {
  CreateLock: "Create lock",
  CreateListing: "List claim",
  BuyListing: "Buy claim",
  CancelListing: "Cancel listing",
  ExpireListing: "Release expired listing",
  Redeem: "Redeem claim",
};

export async function history(
  account: string,
  cursor: string | null,
): Promise<ActivityHistory> {
  let before: { block_height: number; index: number } | null = null;
  if (cursor) {
    if (!/^\d{1,10}:\d{1,10}$/.test(cursor))
      throw new Error("Invalid history cursor.");
    const [height, index] = cursor.split(":").map(Number);
    if (height < 1 || height > 2147483647 || index > 2147483647)
      throw new Error("Invalid history cursor.");
    before = { block_height: height, index };
  }
  // Scope the caller and realm to the same message. Realm events also include
  // incoming sales made by a buyer, so sellers can see those transactions.
  const wallet = {
    _and: [
      {
        messages: {
          // The indexer uses its own message label, not the wallet's Amino type.
          typeUrl: { eq: "exec" },
          value: { MsgCall: { pkg_path: { eq: chain.realm } } },
        },
      },
      {
        _or: [
          {
            messages: {
              value: {
                MsgCall: {
                  caller: { eq: account },
                  pkg_path: { eq: chain.realm },
                },
              },
            },
          },
          {
            response: {
              events: {
                GnoEvent: {
                  pkg_path: { eq: chain.realm },
                  attrs: { value: { eq: account } },
                },
              },
            },
          },
        ],
      },
    ],
  };
  const where = before
    ? {
        _and: [
          wallet,
          {
            _or: [
              { block_height: { lt: before.block_height } },
              {
                block_height: { eq: before.block_height },
                index: { lt: before.index },
              },
            ],
          },
        ],
      }
    : wallet;
  const result = await query<{ getTransactions: IndexedTransaction[] | null }>(
    `
    query WalletHistory($where: FilterTransaction!, $limit: Int!) {
      getTransactions(where: $where, order: {heightAndIndex: DESC}, limit: $limit) {
        hash block_height index success
        messages { value { ... on MsgCall { caller pkg_path func } } }
        response { log error events { ... on GnoEvent { type pkg_path attrs { key value } } } }
      }
    }`,
    { where, limit: pageSize + 1 },
  );
  // The Onyx indexer serializes an empty result as null rather than [].
  // query() has already rejected GraphQL errors, including partial failures.
  if (result.getTransactions === null)
    return { operations: [], nextCursor: null };
  if (!Array.isArray(result.getTransactions))
    throw new Error("Invalid transaction history response.");
  const scanned = result.getTransactions.slice(0, pageSize);
  const last = scanned[scanned.length - 1];
  const nextCursor =
    result.getTransactions.length > pageSize && last
      ? `${last.block_height}:${last.index}`
      : null;
  // Some indexer versions let undecodable messages through nested filters.
  // Recheck the decoded caller/realm and events before exposing any row.
  const rows = scanned.filter(
    (row) =>
      row.messages.some(
        ({ value }) =>
          value.pkg_path === chain.realm && value.caller === account,
      ) ||
      row.response.events.some(
        (event) =>
          event.pkg_path === chain.realm &&
          event.attrs?.some((attr) => attr.value === account),
      ),
  );
  if (!rows.length) return { operations: [], nextCursor };
  const heights = [...new Set(rows.map((row) => row.block_height))];
  const blocks = await query<{
    getBlocks: { height: number; time: string; chain_id: string }[];
  }>(
    `
    query HistoryTimes($where: FilterBlock!, $limit: Int!) {
      getBlocks(where: $where, limit: $limit) { height time chain_id }
    }`,
    {
      where: { _or: heights.map((height) => ({ height: { eq: height } })) },
      limit: heights.length,
    },
  );
  const times = new Map(
    blocks.getBlocks.map((block) => {
      if (block.chain_id !== chain.id)
        throw new Error("Transaction history network mismatch.");
      return [block.height, block.time];
    }),
  );
  const operations = rows.map((row) => {
    const time = times.get(row.block_height);
    if (
      !time ||
      !Number.isFinite(Date.parse(time)) ||
      typeof row.success !== "boolean"
    )
      throw new Error("Invalid transaction history data.");
    const hash = transactionHash(row.hash).hex;
    const calls = row.messages.filter(
      ({ value }) => value.pkg_path === chain.realm,
    );
    const incomingSale = row.response.events.some(
      (event) =>
        event.pkg_path === chain.realm &&
        event.type === "ClaimSold" &&
        event.attrs.some(
          (attr) => attr.key === "seller" && attr.value === account,
        ),
    );
    const label = incomingSale
      ? "Claim sold"
      : [
          ...new Set(
            calls.map(
              ({ value }) =>
                actionLabels[value.func ?? ""] ?? value.func ?? "Contract call",
            ),
          ),
        ].join(", ") || "Claim transaction";
    return {
      id: hash,
      account,
      submittedAt: time,
      label,
      hash,
      height: String(row.block_height),
      state: row.success ? ("confirmed" as const) : ("failed" as const),
      error: row.success
        ? undefined
        : row.response.error ||
          row.response.log ||
          "Transaction execution failed.",
    };
  });
  return { operations, nextCursor };
}
