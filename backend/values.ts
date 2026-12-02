import "server-only";

export function executionSucceeded(result: Record<string, unknown>): boolean {
  const base = (result.ResponseBase ?? result) as Record<string, unknown>;
  if (!base || typeof base !== "object") return false;
  const recognized = "Error" in base || "error" in base || "code" in base;
  return (
    recognized &&
    base.Error == null &&
    base.error == null &&
    (base.code === undefined || String(base.code) === "0")
  );
}

export function transactionHash(value: string) {
  if (!/^[0-9a-fA-F]{64}$/.test(value) && !/^[A-Za-z0-9+/]{43}=$/.test(value))
    throw new Error("Invalid transaction hash.");
  const bytes = Buffer.from(
    value,
    /^[0-9a-fA-F]{64}$/.test(value) ? "hex" : "base64",
  );
  if (bytes.length !== 32)
    throw new Error("Transaction hash must be 32 bytes.");
  return {
    hex: bytes.toString("hex").toUpperCase(),
    base64: bytes.toString("base64"),
  };
}
