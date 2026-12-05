"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Transactions } from "@/app/lib/transactions";
import type { TransactionDependencies } from "@/app/lib/transactions";

export function useTransactions(
  dependencies: TransactionDependencies,
  storageKey: string,
) {
  const current = useRef(dependencies);
  current.current = dependencies;
  const [transactions] = useState(
    () =>
      new Transactions({
        account: () => current.current.account(),
        revision: () => current.current.revision(),
        available: () => current.current.available(),
        request: (...args) => current.current.request(...args),
        lookup: (hash) => current.current.lookup(hash),
        refresh: () => current.current.refresh(),
      }),
  );
  const state = useSyncExternalStore(
    transactions.subscribe,
    transactions.snapshot,
    transactions.snapshot,
  );
  useEffect(() => {
    transactions.start();
    let serialized: string | null = null;
    try {
      serialized = localStorage.getItem(storageKey);
    } catch {
      /* Storage may be disabled. */
    }
    transactions.restore(serialized);
    return () => transactions.stop();
  }, [transactions, storageKey]);
  useEffect(() => {
    if (!state.restored) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(
          state.operations.filter(
            (item) => item.state === "pending" && item.hash,
          ),
        ),
      );
    } catch {
      /* Session tracking still works without persistent storage. */
    }
  }, [state.operations, state.restored, storageKey]);
  return { ...state, transactions };
}
