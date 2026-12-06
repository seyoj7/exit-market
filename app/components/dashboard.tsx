"use client";

import "./dashboard.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Wallet from "./wallet";
import { MarketContext } from "./market-context";
import TransactionStatus from "./transaction-status";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot } from "@/types/chain";
import { chain, requestTransaction } from "@/app/lib/wallet";
import { useTransactions } from "@/app/hooks/use-transactions";
import type { Account } from "@/app/lib/wallet";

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

const pages: { href: string; title: string; description?: string }[] = [
  { href: "/", title: "Overview" },
  {
    href: "/marketplace",
    title: "Marketplace",
    description: "Browse and purchase claims available on Onyx.",
  },
  {
    href: "/claims",
    title: "My claims",
    description: "Manage your claims and listings.",
  },
  {
    href: "/create",
    title: "Create a lock",
    description: "Lock testnet GNOT and create a transferable claim.",
  },
  {
    href: "/activity",
    title: "Activity",
    description:
      "Track wallet approvals and your ExitMarket transaction history.",
  },
];

export default function Dashboard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOverview = pathname === "/";
  const currentPage = pages.find((page) => page.href === pathname);
  const [account, setAccount] = useState<Account | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const connected = useRef<Account | null>(null);
  const walletRevision = useRef(0);
  const generation = useRef(0);
  const mounted = useRef(true);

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
      walletRevision.current++;
      connected.current = next;
      setAccount(next);
      void refresh();
    },
    [refresh],
  );

  const { transactions, operations, latest, signing, checking } =
    useTransactions(
      {
        account: () => connected.current?.address,
        revision: () => walletRevision.current,
        available: () => Boolean(snapshot && !loading && window.adena),
        request: (address, action, isCurrent) =>
          requestTransaction(window.adena!, address, action, isCurrent),
        lookup: (hash) => api(new URLSearchParams({ hash })),
        refresh: () => refresh(),
      },
      `exitmarket:pending:${chain.id}:${chain.realm}`,
    );
  const { submit, confirm } = transactions;
  const ready = transactions.canSubmit();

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
            {pages.map((page) => (
              <Link
                key={page.href}
                href={page.href}
                className={pathname === page.href ? "active" : ""}
                aria-current={pathname === page.href ? "page" : undefined}
              >
                {page.title}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <span className="network-pill">
              <span className="status-dot" /> Onyx testnet
            </span>
            <Wallet busy={signing} onAccountChange={walletChanged} />
          </div>
        </div>
      </header>
      <div className="workspace" id="overview">
        <div className="content">
          {currentPage && !isOverview && (
            <div className="page-heading">
              <div>
                <div className="kicker">
                  <span className="spark" aria-hidden="true">
                    &#10022;
                  </span>{" "}
                  EXITMARKET
                </div>
                <h1>{currentPage.title}</h1>
                <p>{currentPage.description}</p>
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
          <TransactionStatus
            account={account?.address}
            latest={latest}
            operations={operations}
            checking={checking}
            confirm={confirm}
          />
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
              <span className="footer-brand">
                &copy; ExitMarket <span className="footer-sep">/</span>
                <a
                  className="footer-github"
                  href="https://github.com/seyoj7/exit-market"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="ExitMarket on GitHub"
                  title="View source on GitHub"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 .297C5.37.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.043-1.61-4.043-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.729.083-.729 1.205.084 1.838 1.237 1.838 1.237 1.07 1.835 2.809 1.305 3.495.998.108-.776.418-1.305.762-1.605-2.665-.3-5.466-1.334-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23a11.5 11.5 0 0 1 3-.404c1.02.005 2.045.138 3 .404 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                  </svg>
                </a>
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
