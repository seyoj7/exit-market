import type { ActivityOperation } from "../../types/activity.ts";
import type { Action } from "./wallet.ts";
import { WalletError, transactionHash } from "./wallet.ts";
import { mergeActivity, unresolvedActivity } from "./activity.ts";

type Confirmation = {
  status: "pending" | "confirmed" | "failed";
  height?: string;
  log?: string;
};
export type TransactionDependencies = {
  account: () => string | undefined;
  revision: () => number;
  available: () => boolean;
  request: (
    account: string,
    action: Action,
    isCurrent: () => boolean,
  ) => Promise<string>;
  lookup: (hash: string) => Promise<Confirmation>;
  refresh: () => Promise<void>;
  wait?: () => Promise<void>;
};
type State = {
  operations: ActivityOperation[];
  latest: ActivityOperation | null;
  signing: boolean;
  checking: boolean;
  restored: boolean;
};

// Own request identity and synchronous locks outside React render closures.
// The same coordinator is used by the app and asynchronous regression tests.
export class Transactions {
  private state: State = {
    operations: [],
    latest: null,
    signing: false,
    checking: false,
    restored: false,
  };
  private listeners = new Set<() => void>();
  private active = false;
  private lifetime = 0;
  private dependencies: TransactionDependencies;

  constructor(dependencies: TransactionDependencies) {
    this.dependencies = dependencies;
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  start() {
    this.active = true;
    this.lifetime++;
  }
  stop() {
    this.active = false;
    this.lifetime++;
  }
  private update(next: Partial<State>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((listener) => listener());
  }
  private record(operation: ActivityOperation) {
    this.update({
      latest: operation,
      operations: [
        operation,
        ...this.state.operations.filter((item) => item.id !== operation.id),
      ],
    });
  }
  private captureSession(account: string) {
    const revision = this.dependencies.revision();
    const lifetime = this.lifetime;
    const isActive = () => this.active && this.lifetime === lifetime;
    return {
      isActive,
      isCurrent: () =>
        isActive() &&
        this.dependencies.revision() === revision &&
        this.dependencies.account() === account,
    };
  }
  restore(serialized: string | null) {
    const restored: ActivityOperation[] = [];
    try {
      const stored: unknown = JSON.parse(serialized || "[]");
      if (Array.isArray(stored)) {
        for (const item of stored) {
          if (
            item &&
            typeof item === "object" &&
            item.state === "pending" &&
            typeof item.id === "string" &&
            typeof item.label === "string" &&
            typeof item.account === "string" &&
            /^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(item.account) &&
            typeof item.hash === "string" &&
            /^[a-fA-F0-9]{64}$/.test(item.hash) &&
            typeof item.submittedAt === "string" &&
            Number.isFinite(Date.parse(item.submittedAt)) &&
            !restored.some(
              (entry) =>
                entry.id === item.id || entry.hash === item.hash.toUpperCase(),
            )
          ) {
            restored.push({
              id: item.id,
              account: item.account,
              label: item.label,
              hash: item.hash.toUpperCase(),
              submittedAt: item.submittedAt,
              state: "pending",
            });
          }
        }
      }
    } catch {
      /* Corrupt or unavailable storage cannot invent transaction status. */
    }
    this.update({
      restored: true,
      operations: mergeActivity(restored, this.state.operations),
    });
  }
  canSubmit() {
    const account = this.dependencies.account();
    return Boolean(
      this.active &&
      this.state.restored &&
      account &&
      this.dependencies.available() &&
      !this.state.signing &&
      !this.state.checking &&
      unresolvedActivity(this.state.operations, account).length === 0,
    );
  }
  submit = async (action: Action, label: string) => {
    if (!this.canSubmit()) return;
    const account = this.dependencies.account()!;
    const { isCurrent } = this.captureSession(account);
    const operation: ActivityOperation = {
      id: crypto.randomUUID(),
      account,
      submittedAt: new Date().toISOString(),
      label,
      state: "signature",
    };
    this.update({ signing: true });
    this.record(operation);
    let hash: string;
    try {
      hash = transactionHash(
        await this.dependencies.request(account, action, isCurrent),
      ).hex;
      // Signing may finish after an account switch. Keep its original owner.
      this.record({ ...operation, state: "pending", hash });
    } catch (error) {
      this.record({
        ...operation,
        state:
          error instanceof WalletError && error.rejected
            ? "rejected"
            : "failed",
        error:
          error instanceof Error ? error.message : "Wallet request failed.",
      });
      return;
    } finally {
      this.update({ signing: false });
    }
    if (isCurrent()) await this.confirm(hash);
  };
  confirm = async (hash: string) => {
    if (!this.active || this.state.checking || this.state.signing) return;
    const target = this.state.operations.find(
      (item) =>
        item.state === "pending" &&
        item.hash === hash.toUpperCase() &&
        item.account === this.dependencies.account(),
    );
    // Never fall back to the latest request's identity for an unrelated hash.
    if (!target?.hash) return;
    const { isCurrent, isActive } = this.captureSession(target.account);
    this.update({ checking: true });
    try {
      for (let attempt = 0; attempt < 40 && isCurrent(); attempt++) {
        const result = await this.dependencies.lookup(target.hash);
        if (!isActive()) return;
        if (result.status === "confirmed" || result.status === "failed") {
          if (
            typeof result.height !== "string" ||
            !/^[1-9]\d*$/.test(result.height)
          )
            throw new Error("Invalid transaction inclusion response.");
          this.record({
            ...target,
            state: result.status,
            height: result.height,
            error:
              result.status === "failed"
                ? result.log || "Transaction execution failed."
                : undefined,
          });
          // A read failure after inclusion must never revert confirmed to pending.
          if (isCurrent()) {
            try {
              await this.dependencies.refresh();
            } catch {
              /* The confirmed outcome remains authoritative. */
            }
          }
          return;
        }
        if (result.status !== "pending")
          throw new Error("Unrecognized confirmation response.");
        if (!isCurrent()) return;
        await (this.dependencies.wait?.() ??
          new Promise((resolve) => setTimeout(resolve, 3000)));
      }
      if (isCurrent())
        this.record({
          ...target,
          error:
            "Inclusion is not confirmed yet. Check status before submitting again.",
        });
    } catch (error) {
      if (isActive())
        this.record({
          ...target,
          error: `Confirmation unavailable: ${error instanceof Error ? error.message : "RPC failure"}. Check status before submitting again.`,
        });
    } finally {
      this.update({ checking: false });
    }
  };
}
