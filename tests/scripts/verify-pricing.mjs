import assert from "node:assert/strict";
import { snapshot } from "../../backend/rpc.ts";
import { listingPricing, remainingSeconds } from "../../app/lib/pricing.ts";

// Read-only check of the configured realm's first page, pinned to one block.
// No wallet, signing keys, faucet funds or transactions are needed.
const state = await snapshot(null, "0", "0");
assert.ok(state.listings.length > 0, "No listings available to verify pricing against live data.");

function verifyPercentage(display, numerator, denominator) {
  assert.match(display, /^-?\d+\.\d{2}%$/);
  const scaled = BigInt(display.replace(/[.%]/g, ""));
  const remainder = numerator * 10000n - scaled * denominator;
  assert.ok((remainder < 0n ? -remainder : remainder) < denominator, "Displayed percentage must truncate within one basis point.");
  assert.equal(display.startsWith("-"), numerator < 0n);
}

const listings = state.listings.map((listing) => {
  const metrics = listingPricing(listing);
  assert.ok(metrics, `Listing ${listing.id} has invalid pricing data.`);
  const face = BigInt(listing.amount), ask = BigInt(listing.price);
  assert.equal(BigInt(metrics.grossGain) + ask, face);
  if (ask > face) {
    assert.equal(metrics.discount, null, "Premium listings must not show a negative discount.");
    assert.equal(metrics.discountBasisPoints, null);
  } else {
    verifyPercentage(metrics.discount, face - ask, face);
  }
  verifyPercentage(metrics.grossReturn, face - ask, ask);
  const seconds = remainingSeconds(listing.maturity, state.time);
  assert.notEqual(seconds, null);
  const chainSeconds = BigInt(Math.floor(Date.parse(state.time) / 1000));
  assert.equal(seconds, BigInt(listing.maturity) <= chainSeconds ? 0n : BigInt(listing.maturity) - chainSeconds);
  return { id: listing.id, status: listing.status, amount: listing.amount, price: listing.price, ...metrics, remainingSeconds: seconds };
});
console.log(JSON.stringify({ height: state.height, time: state.time, verifiedListings: listings.length, listings }, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
