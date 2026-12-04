export type ActivityOperation = {
  id: string;
  account: string;
  submittedAt: string;
  label: string;
  state: "signature" | "pending" | "confirmed" | "rejected" | "failed";
  hash?: string;
  height?: string;
  error?: string;
};

export type ActivityHistory = {
  operations: ActivityOperation[];
  nextCursor: string | null;
};
