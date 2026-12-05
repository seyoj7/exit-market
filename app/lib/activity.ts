import type { ActivityOperation } from "@/types/activity";

export function unresolvedActivity(
  operations: ActivityOperation[],
  address: string | undefined,
) {
  return operations.filter(
    (item) =>
      item.account === address &&
      (item.state === "pending" || item.state === "signature"),
  );
}

export function mergeActivity(
  local: ActivityOperation[],
  history: ActivityOperation[],
) {
  const entries = new Map<string, ActivityOperation>();
  for (const item of [...local, ...history]) {
    const key = item.hash ? item.hash.toUpperCase() : item.id;
    const previous = entries.get(key);
    // Chain inclusion wins over pending local requests; local final status also
    // wins if a refreshed indexer has not caught up yet.
    if (
      !previous ||
      item.state === "confirmed" ||
      item.state === "failed" ||
      (previous.state !== "confirmed" && previous.state !== "failed")
    )
      entries.set(key, item);
  }
  return [...entries.values()].sort(
    (a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt),
  );
}
