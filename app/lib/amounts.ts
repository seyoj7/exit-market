export const MAX_INT64 = BigInt("9223372036854775807");

export function positiveInteger(value: string): string {
  if (!/^[1-9]\d*$/.test(value) || BigInt(value) > MAX_INT64)
    throw new Error("Enter a positive integer within the contract limit.");
  return value;
}

export function toUgnot(value: string): string {
  if (!/^\d+(\.\d{1,6})?$/.test(value))
    throw new Error("Enter GNOT with at most six decimal places.");
  const [whole, fraction = ""] = value.split(".");
  return positiveInteger(
    (
      BigInt(whole) * BigInt(1000000) +
      BigInt(fraction.padEnd(6, "0"))
    ).toString(),
  );
}

export function assertListingPrice(amount: string, price: string): void {
  positiveInteger(amount);
  positiveInteger(price);
  if (BigInt(price) > BigInt(amount))
    throw new Error(
      "Asking price cannot exceed the listed face amount (minimum discount: 0%).",
    );
}

export function formatGnot(value: string): string {
  const signedAmount = BigInt(value);
  const amount = signedAmount < BigInt(0) ? -signedAmount : signedAmount;
  const whole = amount / BigInt(1000000);
  const fraction = (amount % BigInt(1000000))
    .toString()
    .padStart(6, "0")
    .replace(/0+$/, "");
  return `${signedAmount < BigInt(0) ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}
