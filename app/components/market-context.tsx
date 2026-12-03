"use client";

import { createContext, useContext } from "react";
import type { Snapshot } from "@/types/chain";
import type { Account, Action } from "@/app/lib/wallet";

export type Operation = {
  id: string;
  account: string;
  submittedAt: string;
  label: string;
  state: "signature" | "pending" | "confirmed" | "rejected" | "failed";
  hash?: string;
  height?: string;
  error?: string;
};

export type MarketSession = {
  account: Account | null;
  snapshot: Snapshot | null;
  loading: boolean;
  ready: boolean;
  submit: (action: Action, label: string) => Promise<void>;
  refresh: (claimsCursor?: string, listingsCursor?: string) => Promise<void>;
  operations: Operation[];
  checking: boolean;
  confirm: (hash: string, label: string) => Promise<void>;
};

export const MarketContext = createContext<MarketSession | null>(null);

export function useMarketSession() {
  const session = useContext(MarketContext);
  if (!session) throw new Error("Market session is unavailable.");
  return session;
}
