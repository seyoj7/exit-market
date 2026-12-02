"use client";

import "./page.css";
import Wallet from "./components/wallet";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatGnot, toUgnot, positiveInteger } from "@/app/lib/amounts";
import type { Snapshot } from "@/types/chain";
import { chain, requestTransaction, WalletError } from "@/app/lib/wallet";
import type { Action, Account } from "@/app/lib/wallet";

type Operation = {
  label: string;
  state: "signature" | "pending" | "confirmed" | "rejected" | "failed";
  hash?: string;
  height?: string;
  error?: string;
};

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

export default function Home() {
  const [account, setAccount] = useState<Account | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [dismissedOperation, setDismissedOperation] =
    useState<Operation | null>(null);
  const [amount, setAmount] = useState("");
  const [minutes, setMinutes] = useState("60");
  const [claim, setClaim] = useState("");
  const [face, setFace] = useState("");
  const [price, setPrice] = useState("");
  const busy = useRef(false);
  const connected = useRef<Account | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);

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
      setClaim("");
      void refresh();
    },
    [refresh],
  );

  const ready = Boolean(account && snapshot && !loading && !busy.current);

  async function confirm(hash: string, label: string) {
    try {
      for (let attempt = 0; attempt < 40 && mounted.current; attempt++) {
        const result = await api(new URLSearchParams({ hash }));
        if (result.status === "confirmed" || result.status === "failed") {
          busy.current = false;
          setOperation({
            label,
            state: result.status,
            hash,
            height: result.height,
            error:
              result.status === "failed"
                ? result.log || "Transaction execution failed."
                : undefined,
          });
          await refresh();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      if (mounted.current)
        setOperation({
          label,
          state: "pending",
          hash,
          error:
            "Inclusion is not confirmed yet. Check status before submitting again.",
        });
    } catch (e) {
      if (mounted.current)
        setOperation({
          label,
          state: "pending",
          hash,
          error: `Confirmation unavailable: ${e instanceof Error ? e.message : "RPC failure"}. Check status before submitting again.`,
        });
    }
    // Keep the submission lock while inclusion is unknown, including RPC outages.
  }

  async function submit(action: Action, label: string) {
    if (busy.current || !connected.current || !window.adena || !snapshot)
      return;
    busy.current = true;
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

  function lock(event: React.FormEvent) {
    event.preventDefault();
    try {
      const duration = positiveInteger(minutes);
      if (BigInt(duration) > BigInt(525600))
        throw new Error("Choose a duration of at most one year.");
      const maturity = (
        BigInt(Math.floor(Date.parse(snapshot!.time) / 1000)) +
        BigInt(duration) * BigInt(60)
      ).toString();
      void submit(
        { name: "CreateLock", amount: toUgnot(amount), maturity },
        "Create lock",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function list(event: React.FormEvent) {
    event.preventDefault();
    try {
      void submit(
        {
          name: "CreateListing",
          claim: positiveInteger(claim),
          amount: toUgnot(face),
          price: toUgnot(price),
        },
        "List claim",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const owned =
    snapshot?.claims.filter((c) => c.owner === account?.address) ?? [];
  const now = snapshot
    ? BigInt(Math.floor(Date.parse(snapshot.time) / 1000))
    : BigInt(0);

  return (
    <main>
      <header>
        <div>
          <p className="eyebrow">ONYX TESTNET · TEST GNOT ONLY</p>
          <h1>ExitMarket</h1>
          <p>Trade the claim. Keep the maturity.</p>
        </div>
        <Wallet busy={busy.current} onAccountChange={walletChanged} />
      </header>
      <p className="notice">
        A claim is a right to redeem escrowed testnet GNOT at maturity. No
        interest is created. Wallet transactions may charge gas and storage
        deposits in addition to the amount shown.
      </p>
      <div className="toolbar">
        <span>
          {loading
            ? "Reading chain…"
            : snapshot
              ? `Confirmed block ${snapshot.height} · ${new Date(snapshot.time).toLocaleString()}`
              : "Chain state unavailable"}
        </span>
        <button
          className="secondary"
          disabled={loading}
          onClick={() => void refresh()}
        >
          Refresh from chain
        </button>
      </div>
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
          {operation.height && <span> · Block {operation.height}</span>}
          {operation.hash && (
            <p>
              <code>{operation.hash}</code>
            </p>
          )}
          {operation.error && <p>{operation.error}</p>}
          {operation.state === "pending" && operation.hash && (
            <button
              className="secondary"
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
                View confirmed transaction on Onyx RPC
              </a>{" "}
              ·{" "}
              <a href="https://gnoscan.io" target="_blank" rel="noreferrer">
                Open GnoScan
              </a>{" "}
              (select Onyx and search this hash)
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
            onClick={() => void confirm(operation.hash!, operation.label)}
          >
            Check confirmation
          </button>
        )}
      <section className="stats" aria-label="Chain balances">
        <article>
          <p>Wallet GNOT</p>
          <strong>
            {snapshot?.balance != null ? formatGnot(snapshot.balance) : "—"}
          </strong>
        </article>
        <article>
          <p>Outstanding principal</p>
          <strong>{snapshot ? formatGnot(snapshot.principal) : "—"}</strong>
        </article>
        <article>
          <p>Realm escrow GNOT</p>
          <strong>{snapshot ? formatGnot(snapshot.escrow) : "—"}</strong>
        </article>
      </section>
      <div className="forms">
        <section>
          <h2>Create a lock</h2>
          <form onSubmit={lock}>
            <label>
              Amount in GNOT
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                placeholder="100"
              />
            </label>
            <label>
              Duration in minutes
              <input
                inputMode="numeric"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                required
              />
            </label>
            <p>
              Duration starts from the latest loaded chain timestamp. The
              contract enforces maturity using chain time.
            </p>
            <button disabled={!ready}>Lock with Adena</button>
          </form>
        </section>
        <section>
          <h2>List part or all of a claim</h2>
          <form onSubmit={list}>
            <label>
              Owned claim
              <select
                value={claim}
                onChange={(e) => setClaim(e.target.value)}
                required
              >
                <option value="">Select a claim</option>
                {owned
                  .filter((c) => c.status === "active")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.id} ·{" "}
                      {formatGnot(
                        (BigInt(c.amount) - BigInt(c.reserved)).toString(),
                      )}{" "}
                      GNOT available
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Face amount in GNOT
              <input
                inputMode="decimal"
                value={face}
                onChange={(e) => setFace(e.target.value)}
                required
              />
            </label>
            <label>
              Total asking price in GNOT
              <input
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </label>
            <button disabled={!ready}>List with Adena</button>
          </form>
        </section>
      </div>
      <section>
        <h2>Claims</h2>
        <p>
          Showing a page of global claims with their owner wallet addresses.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Claim</th>
                <th>Owner</th>
                <th>GNOT / reserved</th>
                <th>Maturity</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {snapshot?.claims.map((c) => (
                <tr key={c.id}>
                  <td>#{c.id}</td>
                  <td>
                    <code>{c.owner}</code>
                  </td>
                  <td>
                    {formatGnot(c.amount)} / {formatGnot(c.reserved)}
                  </td>
                  <td>
                    {new Date(Number(c.maturity) * 1000).toLocaleString()}
                  </td>
                  <td>{c.status}</td>
                  <td>
                    {c.owner === account?.address && c.status === "active" && (
                      <button
                        disabled={
                          !ready ||
                          now < BigInt(c.maturity) ||
                          BigInt(c.reserved) > BigInt(0)
                        }
                        onClick={() =>
                          void submit(
                            { name: "Redeem", claim: c.id },
                            "Redeem claim",
                          )
                        }
                      >
                        Redeem
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {snapshot?.claims.length === 0 && <p>No claims on this page.</p>}
        <button
          className="secondary"
          disabled={loading || !snapshot || snapshot.claims.length < 100}
          onClick={() =>
            void refresh(snapshot!.claims.at(-1)!.id, snapshot!.listingsCursor)
          }
        >
          Next claims page
        </button>
      </section>
      <section>
        <h2>Marketplace</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Listing</th>
                <th>Face GNOT</th>
                <th>Ask GNOT</th>
                <th>Maturity</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {snapshot?.listings.map((l) => (
                <tr key={l.id}>
                  <td>#{l.id}</td>
                  <td>{formatGnot(l.amount)}</td>
                  <td>{formatGnot(l.price)}</td>
                  <td>
                    {new Date(Number(l.maturity) * 1000).toLocaleString()}
                  </td>
                  <td>{l.status}</td>
                  <td>
                    {l.status === "active" && l.seller !== account?.address && (
                      <button
                        disabled={!ready || now >= BigInt(l.maturity)}
                        onClick={() =>
                          void submit(
                            {
                              name: "BuyListing",
                              listing: l.id,
                              price: l.price,
                            },
                            `Buy listing #${l.id}`,
                          )
                        }
                      >
                        Buy for {formatGnot(l.price)} GNOT
                      </button>
                    )}
                    {(l.status === "active" || l.status === "expired") &&
                      l.seller === account?.address && (
                        <button
                          className="secondary"
                          disabled={!ready}
                          onClick={() =>
                            void submit(
                              { name: "CancelListing", listing: l.id },
                              "Cancel listing",
                            )
                          }
                        >
                          Cancel
                        </button>
                      )}
                    {l.status === "expired" && (
                      <button
                        className="secondary"
                        disabled={!ready}
                        onClick={() =>
                          void submit(
                            { name: "ExpireListing", listing: l.id },
                            "Release expired listing",
                          )
                        }
                      >
                        Release reservation
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {snapshot?.listings.length === 0 && <p>No listings on this page.</p>}
        <button
          className="secondary"
          disabled={loading || !snapshot || snapshot.listings.length < 100}
          onClick={() =>
            void refresh(snapshot!.claimsCursor, snapshot!.listings.at(-1)!.id)
          }
        >
          Next listings page
        </button>
      </section>
      <footer>
        <a href="https://www.adena.app/" target="_blank" rel="noreferrer">
          Get Adena
        </a>{" "}
        ·{" "}
        <a href="https://faucet.gno.land/" target="_blank" rel="noreferrer">
          Testnet faucet
        </a>
      </footer>
    </main>
  );
}
