import { assertListingPrice, positiveInteger } from "./amounts.ts";

export const chain = {
  id: process.env.NEXT_PUBLIC_GNO_CHAIN_ID ?? "",
  rpc: process.env.NEXT_PUBLIC_GNO_RPC_URL ?? "",
  realm: process.env.NEXT_PUBLIC_GNO_REALM_PATH ?? "",
};

function validateConfig() {
  if (!chain.id || !chain.rpc || !chain.realm)
    throw new WalletError(
      "Set NEXT_PUBLIC_GNO_CHAIN_ID, NEXT_PUBLIC_GNO_RPC_URL and NEXT_PUBLIC_GNO_REALM_PATH in .env.",
    );
  if (chain.id !== "onyx-1")
    throw new WalletError("Only Onyx testnet is supported.");
  const url = new URL(chain.rpc);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new WalletError(
      "Configure an HTTPS testnet RPC URL without credentials.",
    );
  if (!/^gno\.land\/r\/[a-zA-Z0-9._~-]+\/[a-zA-Z0-9/_~-]+$/.test(chain.realm))
    throw new WalletError("Invalid deployed realm path.");
}

export function transactionHash(value: string) {
  let bytes: Uint8Array;
  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    bytes = Uint8Array.from(value.match(/../g)!, (part) => parseInt(part, 16));
  } else {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(value))
      throw new Error("Wallet returned an invalid transaction hash.");
    bytes = Uint8Array.from(atob(value), (part) => part.charCodeAt(0));
  }
  if (bytes.length !== 32)
    throw new Error("Transaction hash must be 32 bytes.");
  return {
    hex: Array.from(bytes, (n) => n.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase(),
    base64: btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join("")),
  };
}

export type Account = { address: string; chainId: string };
type WalletResponse<T> = {
  code: number;
  status: string;
  type?: string;
  message: string;
  data: T;
};
type Call = {
  type: "/vm.m_call";
  value: {
    caller: string;
    pkg_path: string;
    func: string;
    args: string[];
    send: string;
    max_deposit: string;
  };
};
export type Adena = {
  AddEstablish(
    name: string,
    chainIds?: string[],
  ): Promise<WalletResponse<unknown>>;
  GetAccount(): Promise<WalletResponse<Account>>;
  DoContract(params: {
    messages: Call[];
    memo: string;
    networkInfo: { chainId: string; rpcUrl: string };
  }): Promise<WalletResponse<{ hash: string }>>;
};
declare global {
  interface Window {
    adena?: Adena;
  }
}

export class WalletError extends Error {
  rejected: boolean;
  constructor(message: string, rejected = false) {
    super(message);
    this.rejected = rejected;
  }
}

export function transactionUrl(hash: string): string {
  return `${chain.rpc.replace(/\/$/, "")}/tx?hash=${encodeURIComponent(transactionHash(hash).base64)}`;
}

export function unwrap<T>(response: WalletResponse<T>): T {
  if (response.status !== "success" || response.code !== 0) {
    const text = `${response.type ?? ""} ${response.message ?? ""}`;
    throw new WalletError(
      response.message || "The wallet request failed.",
      /reject|denied|cancel/i.test(text),
    );
  }
  return response.data;
}

export async function getAccount(wallet: Adena): Promise<Account> {
  validateConfig();
  const account = unwrap(await wallet.GetAccount());
  if (account.chainId !== chain.id)
    throw new WalletError(`Switch Adena to Onyx (${chain.id}).`);
  if (!/^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(account.address))
    throw new WalletError("Wallet returned an invalid address.");
  return account;
}

export async function connectWallet(wallet: Adena): Promise<Account> {
  validateConfig();
  const response = await wallet.AddEstablish("ExitMarket", [chain.id]);
  // Adena retains site authorization after reload or an app-only disconnect.
  // Its documented ALREADY_CONNECTED response still needs a fresh account read.
  if (!(response.code === 4001 && response.type === "ALREADY_CONNECTED"))
    unwrap(response);
  return getAccount(wallet);
}

export type Action =
  | { name: "CreateLock"; amount: string; maturity: string }
  | { name: "CreateListing"; claim: string; amount: string; price: string }
  | { name: "BuyListing"; listing: string; price: string }
  | { name: "CancelListing" | "ExpireListing"; listing: string }
  | { name: "Redeem"; claim: string };

export function createCall(address: string, action: Action): Call {
  validateConfig();
  let args: string[];
  let send = "";
  switch (action.name) {
    case "CreateLock":
      args = [positiveInteger(action.maturity)];
      send = `${positiveInteger(action.amount)}ugnot`;
      break;
    case "CreateListing":
      args = [action.claim, action.amount, action.price].map(positiveInteger);
      assertListingPrice(action.amount, action.price);
      break;
    case "BuyListing":
      args = [positiveInteger(action.listing)];
      send = `${positiveInteger(action.price)}ugnot`;
      break;
    case "CancelListing":
    case "ExpireListing":
      args = [positiveInteger(action.listing)];
      break;
    case "Redeem":
      args = [positiveInteger(action.claim)];
      break;
  }
  return {
    type: "/vm.m_call",
    value: {
      caller: address,
      pkg_path: chain.realm,
      func: action.name,
      args,
      send,
      max_deposit: "10000000ugnot",
    },
  };
}

export async function requestTransaction(
  wallet: Adena,
  expected: string,
  action: Action,
  isCurrent: () => boolean = () => true,
): Promise<string> {
  const account = await getAccount(wallet);
  if (account.address !== expected || !isCurrent())
    throw new WalletError(
      "Wallet account changed. Refresh your assets before trying again.",
    );
  const response = unwrap(
    await wallet.DoContract({
      messages: [createCall(account.address, action)],
      memo: "ExitMarket testnet",
      networkInfo: { chainId: chain.id, rpcUrl: chain.rpc },
    }),
  );
  return transactionHash(response.hash).hex;
}
