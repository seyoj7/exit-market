import "server-only";

export const chain = {
  id: process.env.NEXT_PUBLIC_GNO_CHAIN_ID ?? "",
  rpc: process.env.NEXT_PUBLIC_GNO_RPC_URL ?? "",
  realm: process.env.NEXT_PUBLIC_GNO_REALM_PATH ?? "",
};

// This release is testnet-only. Configuration cannot silently select mainnet.
export function validateConfig() {
  if (!chain.id || !chain.rpc || !chain.realm)
    throw new Error(
      "Set NEXT_PUBLIC_GNO_CHAIN_ID, NEXT_PUBLIC_GNO_RPC_URL and NEXT_PUBLIC_GNO_REALM_PATH in .env.",
    );
  if (chain.id !== "onyx-1") throw new Error("Only Onyx testnet is supported.");
  const url = new URL(chain.rpc);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Configure an HTTPS testnet RPC URL without credentials.");
  if (!/^gno\.land\/r\/[a-zA-Z0-9._~-]+\/[a-zA-Z0-9/_~-]+$/.test(chain.realm))
    throw new Error("Invalid deployed realm path.");
}
