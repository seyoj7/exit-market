import assert from "node:assert/strict";
import { test } from "node:test";
import { formatGnot, MAX_INT64 } from "../../app/lib/amounts.ts";
import { formatTimeRemaining, listingPricing, remainingSeconds } from "../../app/lib/pricing.ts";

test("40-for-36 sale distinguishes discount from return on asking price", () => {
  assert.deepEqual(listingPricing({ amount: "40000000", price: "36000000" }), {
    grossGain: "4000000", discount: "10.00%", grossReturn: "11.11%", discountBasisPoints: BigInt(1000),
  });
});

test("preserves exact ugnot and int64 limits above JavaScript's safe integer range", () => {
  const pricing = listingPricing({ amount: MAX_INT64.toString(), price: (MAX_INT64 - BigInt(1)).toString() });
  assert.equal(pricing?.grossGain, "1");
  assert.equal(pricing?.discount, "0.00%");
  assert.equal(formatGnot(pricing!.grossGain), "0.000001");
  assert.equal(formatGnot(MAX_INT64.toString()), "9223372036854.775807");
  assert.equal(listingPricing({ amount: MAX_INT64.toString(), price: "1" })?.grossReturn, "922337203685477580600.00%");
});

test("handles face-price parity, premiums and signed fractional GNOT", () => {
  assert.equal(listingPricing({ amount: "1000000", price: "1000000" })?.discount, "0.00%");
  const premium = listingPricing({ amount: "1000000", price: "1100000" });
  assert.equal(premium?.discount, null);
  assert.equal(premium?.discountBasisPoints, null);
  assert.equal(premium?.grossReturn, "-9.09%");
  assert.equal(formatGnot(premium!.grossGain), "-0.1");
  assert.equal(formatGnot("-1000001"), "-1.000001");
});

test("truncates recurring and sub-basis-point percentages toward zero", () => {
  assert.equal(listingPricing({ amount: "3", price: "2" })?.discount, "33.33%");
  assert.equal(listingPricing({ amount: "3000000", price: "3000001" })?.discount, null);
  assert.equal(listingPricing({ amount: "20001", price: "19001" })?.discountBasisPoints, BigInt(499), "a discount just below 5% must not pass a 5% filter");
});

test("unavailable, malformed, nonpositive and oversized pricing never yields invented metrics", () => {
  for (const value of [undefined, "", "0", "-1", "1.5", "abc", "01", (MAX_INT64 + BigInt(1)).toString()]) {
    assert.equal(listingPricing({ amount: value, price: "1" }), null);
    assert.equal(listingPricing({ amount: "1", price: value }), null);
  }
  assert.equal(listingPricing(null), null);
  assert.equal(listingPricing(undefined), null);
});

test("maturity follows chain block time, including the exact boundary and missing data", () => {
  const chainTime = "2026-12-05T00:00:00.999Z";
  const timestamp = BigInt(Math.floor(Date.parse(chainTime) / 1000));
  assert.equal(remainingSeconds((timestamp + BigInt(1)).toString(), chainTime), BigInt(1));
  assert.equal(remainingSeconds(timestamp.toString(), chainTime), BigInt(0));
  assert.equal(remainingSeconds((timestamp - BigInt(1)).toString(), chainTime), BigInt(0));
  assert.equal(remainingSeconds(timestamp.toString(), undefined), null);
  assert.equal(remainingSeconds(timestamp.toString(), "bad time"), null);
  for (const maturity of [undefined, "bad", "1.5", "-1", (MAX_INT64 + BigInt(1)).toString()]) {
    assert.equal(remainingSeconds(maturity, chainTime), null);
  }
  assert.equal(formatTimeRemaining(null), "Time unavailable");
  assert.equal(formatTimeRemaining(BigInt(0)), "Maturity reached");
  assert.equal(formatTimeRemaining(BigInt(1)), "1s remaining");
  assert.equal(formatTimeRemaining(BigInt(61)), "1m 1s remaining");
  assert.equal(formatTimeRemaining(BigInt(3660)), "1h 1m remaining");
  assert.equal(formatTimeRemaining(BigInt(90000)), "1d 1h remaining");
});
