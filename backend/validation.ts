import "server-only";
import type { Claim, Listing } from "../types/chain.ts";

const maximum = BigInt("9223372036854775807");
const address = /^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/;

export class RequestError extends Error {}

export function accountAddress(value: unknown): value is string {
  return typeof value === "string" && address.test(value);
}

export function historyCursor(cursor: string | null) {
  if (!cursor) return null;
  if (!/^\d{1,10}:\d{1,10}$/.test(cursor))
    throw new RequestError("Invalid history cursor.");
  const [block_height, index] = cursor.split(":").map(Number);
  if (block_height < 1 || block_height > 2147483647 || index > 2147483647)
    throw new RequestError("Invalid history cursor.");
  return { block_height, index };
}
export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function integer(value: unknown, positive = false): value is string {
  return (
    typeof value === "string" &&
    /^(0|[1-9]\d{0,18})$/.test(value) &&
    BigInt(value) <= maximum &&
    (!positive || value !== "0")
  );
}
export function blockTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function page(
  value: unknown,
  cursor: string,
  valid: (row: Record<string, unknown>) => boolean,
) {
  if (!Array.isArray(value) || value.length > 100)
    throw new Error("Invalid realm page.");
  let previous = BigInt(cursor);
  for (const row of value) {
    if (
      !record(row) ||
      !integer(row.id, true) ||
      BigInt(row.id) <= previous ||
      !valid(row)
    )
      throw new Error("Invalid realm record.");
    previous = BigInt(row.id);
  }
}
export function claimsPage(value: unknown, cursor: string): Claim[] {
  page(
    value,
    cursor,
    (row) =>
      integer(row.position, true) &&
      accountAddress(row.owner) &&
      integer(row.amount) &&
      integer(row.reserved) &&
      integer(row.maturity, true) &&
      BigInt(row.reserved) <= BigInt(row.amount) &&
      ((row.status === "active" && row.amount !== "0") ||
        (row.status === "redeemed" &&
          row.amount === "0" &&
          row.reserved === "0")),
  );
  return value as Claim[];
}
export function listingsPage(value: unknown, cursor: string): Listing[] {
  page(
    value,
    cursor,
    (row) =>
      integer(row.claim, true) &&
      accountAddress(row.seller) &&
      integer(row.amount, true) &&
      integer(row.price, true) &&
      integer(row.maturity, true) &&
      typeof row.status === "string" &&
      ["active", "sold", "cancelled", "expired"].includes(row.status),
  );
  return value as Listing[];
}
export function bankBalance(json: string): string {
  const coins: unknown = JSON.parse(json);
  if (typeof coins !== "string")
    throw new Error("Invalid bank balance response.");
  if (coins === "") return "0";
  let native = "0";
  const denominations = new Set<string>();
  for (const coin of coins.split(",")) {
    // Match the pinned Gno std.Coin denomination alphabet, including realm
    // tokens that may coexist with native ugnot in a user's bank balance.
    const match = /^(0|[1-9]\d{0,18})([a-z/][a-z0-9_.:/-]{2,})$/.exec(coin);
    if (!match || !integer(match[1]) || denominations.has(match[2]))
      throw new Error("Invalid bank balance response.");
    denominations.add(match[2]);
    if (match[2] === "ugnot") native = match[1];
  }
  return native;
}
