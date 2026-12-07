// Public Onyx configuration shared by the backend and wallet.
export const chain = {
  id: "onyx-1",
  rpc: "https://rpc.onyx.testnets.gno.land:443",
  realm: "gno.land/r/g1y0pe2z3qpyk86yxk9hv8a6gkeu0dqcdqjp8v2a/v2/exitmarket",
};

export const indexerUrl =
  "https://indexer.onyx.testnets.gno.land/graphql/query";

// This release is testnet-only. Configuration cannot silently select mainnet.
export function validateConfig() {
  if (chain.id !== "onyx-1") throw new Error("Only Onyx testnet is supported.");
  const url = new URL(chain.rpc);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Configure an HTTPS testnet RPC URL without credentials.");
  if (!/^gno\.land\/r\/[a-zA-Z0-9._~-]+\/[a-zA-Z0-9/_~-]+$/.test(chain.realm))
    throw new Error("Invalid deployed realm path.");
}
