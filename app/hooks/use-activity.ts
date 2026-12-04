"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActivityHistory, ActivityOperation } from "@/types/activity";
import { mergeActivity } from "@/app/lib/activity";

export function useActivity(
  address: string | undefined,
  operations: ActivityOperation[],
) {
  const [history, setHistory] = useState<
    ActivityHistory & { account?: string }
  >({ operations: [], nextCursor: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const version = useRef(0);
  const completed = operations
    .filter(
      (item) =>
        item.account === address &&
        (item.state === "confirmed" || item.state === "failed"),
    )
    .map((item) => `${item.id}:${item.state}`)
    .join(",");

  const load = useCallback(
    async (cursor?: string) => {
      request.current?.abort();
      const generation = ++version.current;
      if (!address) {
        setHistory({ operations: [], nextCursor: null });
        setLoading(false);
        setError("");
        return;
      }
      const controller = new AbortController();
      request.current = controller;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ history: "1", account: address });
        if (cursor) params.set("before", cursor);
        const response = await fetch(`/api?${params}`, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(35000),
          ]),
        });
        const result = await response.json();
        if (!response.ok || result.error)
          throw new Error(
            result.error || "Could not load transaction history.",
          );
        if (!Array.isArray(result.operations))
          throw new Error("Invalid transaction history response.");
        if (version.current !== generation) return;
        const page = result as ActivityHistory;
        setHistory((previous) => ({
          account: address,
          operations:
            cursor && previous.account === address
              ? mergeActivity(previous.operations, page.operations)
              : page.operations,
          nextCursor: page.nextCursor,
        }));
      } catch (reason) {
        if (version.current === generation && !controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load transaction history.",
          );
      } finally {
        if (version.current === generation) setLoading(false);
      }
    },
    [address],
  );

  useEffect(() => {
    setHistory({ operations: [], nextCursor: null });
    void load();
    return () => {
      version.current++;
      request.current?.abort();
    };
  }, [load, completed]);

  const current =
    history.account === address
      ? history
      : { operations: [], nextCursor: null };
  return {
    operations: mergeActivity(
      operations.filter((item) => item.account === address),
      current.operations,
    ),
    loading,
    error,
    nextCursor: current.nextCursor,
    refresh: () => void load(),
    loadMore: () => {
      if (current.nextCursor) void load(current.nextCursor);
    },
  };
}
