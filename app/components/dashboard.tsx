"use client";

import "./dashboard.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Wallet from "./wallet";
import { MarketContext } from "./market-context";
import type { Operation } from "./market-context";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot } from "@/types/chain";
import { chain, requestTransaction, WalletError } from "@/app/lib/wallet";
import type { Action, Account } from "@/app/lib/wallet";

async function api(params: URLSearchParams = new URLSearchParams()) {
  const response = await fetch(`/api?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (!response.ok || result.error)
    throw new Error(result.error || "Chain request failed.");
  return result;
}

export default function Dashboard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOverview = pathname === "/";
  const isMarket = pathname === "/marketplace";
  const isClaims = pathname === "/claims";
  const isCreate = pathname === "/create";
  const isActivity = pathname === "/activity";
  const [account, setAccount] = useState<Account | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [operation, updateOperation] = useState<Operation | null>(null);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [activityRestored, setActivityRestored] = useState(false);
  const activityStorageKey = `exitmarket:pending:${chain.id}:${chain.realm}`;
  const [checking, setChecking] = useState(false);
  const confirming = useRef(false);
  const operationInfo = useRef<Pick<
    Operation,
    "id" | "account" | "submittedAt"
  > | null>(null);

  function setOperation(
    next: Omit<Operation, "id" | "account" | "submittedAt">,
    info = operationInfo.current,
  ) {
    if (!info) return;
    const updated = { ...info, ...next };
    updateOperation(updated);
    setOperations((previous) => [
      updated,
      ...previous.filter((item) => item.id !== updated.id),
    ]);
  }
  const [dismissedOperation, setDismissedOperation] =
    useState<Operation | null>(null);
  const busy = useRef(false);
  const connected = useRef<Account | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem(activityStorageKey) || "[]",
      );
      if (Array.isArray(stored)) {
        const restored = stored.filter(
          (item): item is Operation =>
            item &&
            typeof item === "object" &&
            item.state === "pending" &&
            typeof item.id === "string" &&
            typeof item.label === "string" &&
            typeof item.account === "string" &&
            /^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(item.account) &&
            typeof item.hash === "string" &&
            /^[A-Fa-f0-9]{64}$/.test(item.hash) &&
            typeof item.submittedAt === "string" &&
            Number.isFinite(Date.parse(item.submittedAt)),
        );
        setOperations((previous) => [
          ...previous,
          ...restored.filter(
            (entry) =>
              !previous.some(
                (item) => item.id === entry.id || item.hash === entry.hash,
              ),
          ),
        ]);
      }
    } catch {
      /* History remains available when browser storage is disabled. */
    }
    setActivityRestored(true);
  }, [activityStorageKey]);

  useEffect(() => {
    if (!activityRestored) return;
    try {
      localStorage.setItem(
        activityStorageKey,
        JSON.stringify(
          operations.filter((item) => item.state === "pending" && item.hash),
        ),
      );
    } catch {
      /* Pending requests can still be tracked for this session. */
    }
  }, [operations, activityRestored, activityStorageKey]);

  useEffect(() => {
    if (!operation) return;
    const timer = setTimeout(() => setDismissedOperation(operation), 5000);
    return () => clearTimeout(timer);
  }, [operation]);

  const refresh = useCallback(
    async (claimsCursor = "0", listingsCursor = "0") => {
      const version = ++generation.current;
      setLoading(true);
      setError("");
      setSnapshot(null);
      try {
        const params = new URLSearchParams({
          claims: claimsCursor,
          listings: listingsCursor,
        });
        if (connected.current) params.set("account", connected.current.address);
        const result = (await api(params)) as Snapshot;
        if (version === generation.current && mounted.current)
          setSnapshot(result);
      } catch (e) {
        if (version === generation.current && mounted.current)
          setError(
            e instanceof Error ? e.message : "Could not load chain state.",
          );
      } finally {
        if (version === generation.current && mounted.current)
          setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, [refresh]);

  const walletChanged = useCallback(
    (next: Account | null) => {
      connected.current = next;
      setAccount(next);
      void refresh();
    },
    [refresh],
  );

  const ready = Boolean(
    account && snapshot && !loading && !busy.current && !checking,
  );

  async function confirm(hash: string, label: string) {
    if (confirming.current) return;
    const target =
      operations.find(
        (item) =>
          item.hash === hash && item.account === connected.current?.address,
      ) ?? operationInfo.current;
    if (!target) return;
    confirming.current = true;
    setChecking(true);
    try {
      for (let attempt = 0; attempt < 40 && mounted.current; attempt++) {
        const result = await api(new URLSearchParams({ hash }));
        if (result.status === "confirmed" || result.status === "failed") {
          busy.current = false;
          setOperation(
            {
              label,
              state: result.status,
              hash,
              height: result.height,
              error:
                result.status === "failed"
                  ? result.log || "Transaction execution failed."
                  : undefined,
            },
            target,
          );
          await refresh();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      if (mounted.current)
        setOperation(
          {
            label,
            state: "pending",
            hash,
            error:
              "Inclusion is not confirmed yet. Check status before submitting again.",
          },
          target,
        );
    } catch (e) {
      if (mounted.current)
        setOperation(
          {
            label,
            state: "pending",
            hash,
            error: `Confirmation unavailable: ${e instanceof Error ? e.message : "RPC failure"}. Check status before submitting again.`,
          },
          target,
        );
    } finally {
      confirming.current = false;
      if (mounted.current) setChecking(false);
    }
    // Keep the submission lock while inclusion is unknown, including RPC outages.
  }

  async function submit(action: Action, label: string) {
    if (
      busy.current ||
      confirming.current ||
      !connected.current ||
      !window.adena ||
      !snapshot
    )
      return;
    busy.current = true;
    operationInfo.current = {
      id: crypto.randomUUID(),
      account: connected.current.address,
      submittedAt: new Date().toISOString(),
    };
    setOperation({ label, state: "signature" });
    let hash: string | undefined;
    try {
      hash = await requestTransaction(
        window.adena,
        connected.current.address,
        action,
      );
      setOperation({ label, state: "pending", hash });
      await confirm(hash, label);
    } catch (e) {
      if (!hash) busy.current = false;
      setOperation({
        label,
        state:
          e instanceof WalletError && e.rejected
            ? "rejected"
            : hash
              ? "pending"
              : "failed",
        hash,
        error: e instanceof Error ? e.message : "Wallet request failed.",
      });
    }
  }

  return (
    <main className="app-shell">
      <header className="navbar">
        <div className="navbar-inner">
          <Link className="brand" href="/">
            <img className="brand-logo" src="/Logo%20v2.png" alt="" />
            <span>
              EXIT<span className="brand-light">MARKET</span>
            </span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            <Link
              className={isOverview ? "active" : ""}
              aria-current={isOverview ? "page" : undefined}
              href="/"
            >
              Overview
            </Link>
            <Link
              className={isMarket ? "active" : ""}
              aria-current={isMarket ? "page" : undefined}
              href="/marketplace"
            >
              Marketplace
            </Link>
            <Link
              className={isClaims ? "active" : ""}
              aria-current={isClaims ? "page" : undefined}
              href="/claims"
            >
              My claims
            </Link>
            <Link
              className={isCreate ? "active" : ""}
              aria-current={isCreate ? "page" : undefined}
              href="/create"
            >
              Create a lock
            </Link>
            <Link
              className={isActivity ? "active" : ""}
              aria-current={isActivity ? "page" : undefined}
              href="/activity"
            >
              Activity
            </Link>
          </nav>
          <div className="header-actions">
            <span className="network-pill">
              <span className="status-dot" /> Onyx testnet
            </span>
            <Wallet busy={busy.current} onAccountChange={walletChanged} />
          </div>
        </div>
      </header>
      <div className="workspace" id="overview">
        <div className="content">
          {!isOverview && (
            <div className="page-heading">
              <div>
                <div className="kicker">
                  <span className="spark" aria-hidden="true">
                    &#10022;
                  </span>{" "}
                  {isOverview ? "YOUR DEFI DASHBOARD" : "EXITMARKET"}
                </div>
                <h1>
                  {isMarket ? (
                    "Marketplace"
                  ) : isClaims ? (
                    "My claims"
                  ) : isCreate ? (
                    "Create a lock"
                  ) : isActivity ? (
                    "Activity"
                  ) : (
                    <>
                      Make time work <em>for you.</em>
                    </>
                  )}
                </h1>
                <p>
                  {isMarket
                    ? "Browse and purchase claims available on Onyx."
                    : isClaims
                      ? "Manage your claims and listings."
                      : isCreate
                        ? "Lock testnet GNOT and create a transferable claim."
                        : isActivity
                          ? "Track wallet approvals and your ExitMarket transaction history."
                          : "Unlock flexibility from your locked assets. Trade claims, access liquidity, and stay in control."}
                </p>
              </div>
              <button
                className="refresh-button"
                disabled={loading}
                onClick={() => void refresh()}
              >
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                  <path d="M21 3v5h-5" />
                  <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                  <path d="M8 16H3v5" />
                </svg>{" "}
                {loading ? "Refreshing" : "Refresh data"}
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {operation && operation !== dismissedOperation && (
            <section aria-live="polite" className="operation">
              <strong>
                {operation.label}:{" "}
                {operation.state === "signature"
                  ? "awaiting wallet approval"
                  : operation.state}
              </strong>
              {operation.height && (
                <span> &middot; Block {operation.height}</span>
              )}
              {operation.hash && (
                <p>
                  <code>{operation.hash}</code>
                </p>
              )}
              {operation.error && <p>{operation.error}</p>}
              {operation.state === "pending" && operation.hash && (
                <button
                  className="secondary"
                  disabled={checking}
                  onClick={() => void confirm(operation.hash!, operation.label)}
                >
                  Check confirmation
                </button>
              )}
              {operation.state === "confirmed" && operation.hash && (
                <p>
                  <a
                    href={`${chain.rpc.replace(/\/$/, "")}/tx?hash=${encodeURIComponent(`0x${operation.hash}`)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View transaction &#8599;
                  </a>{" "}
                  &middot;{" "}
                  <a href="https://gnoscan.io" target="_blank" rel="noreferrer">
                    GnoScan &#8599;
                  </a>
                </p>
              )}
            </section>
          )}
          {operation &&
            operation === dismissedOperation &&
            operation.state === "pending" &&
            operation.hash && (
              <button
                className="secondary"
                disabled={checking}
                onClick={() => void confirm(operation.hash!, operation.label)}
              >
                Check confirmation
              </button>
            )}
          <MarketContext.Provider
            value={{
              account,
              snapshot,
              loading,
              ready,
              submit,
              refresh,
              operations,
              checking,
              confirm,
            }}
          >
            {children}
          </MarketContext.Provider>
          {isOverview && (
            <footer>
              <span>
                &copy; ExitMarket <span className="footer-sep">/</span> Built
                for flexibility.
              </span>
              <div>
                <a
                  href="https://www.adena.app/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get Adena &#8599;
                </a>
                <a
                  href="https://faucet.gno.land/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Testnet faucet &#8599;
                </a>
              </div>
            </footer>
          )}
        </div>
      </div>
    </main>
  );
}
