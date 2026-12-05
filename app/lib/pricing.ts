import { MAX_INT64 } from "./amounts.ts";

// Percentages truncate toward zero to two decimal places. All token arithmetic
// stays in integer ugnot, including values above Number.MAX_SAFE_INTEGER.
function percent(numerator: bigint, denominator: bigint): string {
  const scaled = (numerator * BigInt(10000)) / denominator;
  const absolute = scaled < BigInt(0) ? -scaled : scaled;
  const sign = numerator < BigInt(0) ? "-" : "";
  return `${sign}${absolute / BigInt(100)}.${(absolute % BigInt(100)).toString().padStart(2, "0")}%`;
}

function positiveAmount(value: string | undefined): bigint | null {
  if (!value || !/^[1-9]\d{0,18}$/.test(value)) return null;
  const amount = BigInt(value);
  return amount <= MAX_INT64 ? amount : null;
}

export function listingPricing(
  listing: { amount?: string; price?: string } | null | undefined,
) {
  const face = positiveAmount(listing?.amount);
  const price = positiveAmount(listing?.price);
  if (face === null || price === null) return null;
  const gain = face - price;
  return {
    grossGain: gain.toString(),
    // Existing realms may contain premium listings. Keep their signed gain
    // truthful, but do not describe a premium as a negative discount.
    discount: gain < BigInt(0) ? null : percent(gain, face),
    grossReturn: percent(gain, price),
    discountBasisPoints:
      gain < BigInt(0) ? null : (gain * BigInt(10000)) / face,
  };
}

export function remainingSeconds(
  maturity: string | undefined,
  chainTime: string | undefined,
): bigint | null {
  const timestamp = chainTime ? Date.parse(chainTime) : NaN;
  if (!maturity || !/^\d{1,19}$/.test(maturity) || !Number.isFinite(timestamp))
    return null;
  const end = BigInt(maturity);
  if (end > MAX_INT64) return null;
  const remaining = end - BigInt(Math.floor(timestamp / 1000));
  return remaining > BigInt(0) ? remaining : BigInt(0);
}

export function formatTimeRemaining(seconds: bigint | null): string {
  if (seconds === null) return "Time unavailable";
  if (seconds <= BigInt(0)) return "Maturity reached";
  if (seconds < BigInt(60)) return `${seconds}s remaining`;
  if (seconds < BigInt(3600))
    return `${seconds / BigInt(60)}m ${seconds % BigInt(60)}s remaining`;
  if (seconds < BigInt(86400))
    return `${seconds / BigInt(3600)}h ${(seconds % BigInt(3600)) / BigInt(60)}m remaining`;
  return `${seconds / BigInt(86400)}d ${(seconds % BigInt(86400)) / BigInt(3600)}h remaining`;
}
