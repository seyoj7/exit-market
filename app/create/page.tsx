"use client";

import { useState } from "react";
import GnotAmount from "../components/gnot-amount";
import Link from "next/link";
import { useMarketSession } from "../components/market-context";
import "./page.css";
import { formatGnot, positiveInteger, toUgnot } from "@/app/lib/amounts";

export default function CreatePage() {
  const session = useMarketSession();
  return <LockForm key={session.account?.address ?? "disconnected"} />;
}

function LockForm() {
  const { account, snapshot, loading, ready, submit } = useMarketSession();
  const [amount, setAmount] = useState("");
  const [minutes, setMinutes] = useState("60");
  const [error, setError] = useState("");
  let principal: string | null = null;
  let maturity: string | null = null;
  try {
    principal = toUgnot(amount);
  } catch {
    /* Incomplete input has no preview. */
  }
  try {
    const duration = positiveInteger(minutes);
    if (snapshot && BigInt(duration) <= BigInt(525600))
      maturity = (
        BigInt(Math.floor(Date.parse(snapshot.time) / 1000)) +
        BigInt(duration) * BigInt(60)
      ).toString();
  } catch {
    /* Incomplete duration has no preview. */
  }
  const balance = snapshot?.balance;
  const exceedsBalance =
    principal !== null &&
    balance != null &&
    BigInt(principal) > BigInt(balance);
  const maturityLabel = maturity
    ? new Date(Number(maturity) * 1000).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      })
    : null;

  function lock(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!ready || !snapshot) return;
    try {
      const value = toUgnot(amount);
      const duration = positiveInteger(minutes);
      if (BigInt(duration) > BigInt(525600))
        throw new Error(
          "Choose a duration of at most 525,600 minutes (one year).",
        );
      if (balance != null && BigInt(value) > BigInt(balance))
        throw new Error("The amount exceeds your available wallet balance.");
      const timestamp = (
        BigInt(Math.floor(Date.parse(snapshot.time) / 1000)) +
        BigInt(duration) * BigInt(60)
      ).toString();
      void submit(
        { name: "CreateLock", amount: value, maturity: timestamp },
        "Create lock",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check your lock details.");
    }
  }

  return (
    <div className="create-lock-page">
      <section
        className="lock-form-card"
        aria-labelledby="lock-details-heading"
      >
        <div className="lock-card-header">
          <span className="lock-icon" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <rect x="5" y="10" width="14" height="11" rx="3" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
            </svg>
          </span>
          <div>
            <h2 id="lock-details-heading">Lock details</h2>
            <p>Choose your principal and when it becomes redeemable.</p>
          </div>
        </div>
        <form onSubmit={lock}>
          <label htmlFor="lock-amount">Amount to lock</label>
          <div className="lock-amount-input">
            <input
              id="lock-amount"
              inputMode="decimal"
              placeholder="0.00"
              required
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
              disabled={!ready}
              aria-describedby="lock-balance"
            />
            <span>GNOT</span>
          </div>
          <div className="lock-balance" id="lock-balance">
            <span>Available balance</span>
            <strong>
              {balance != null ? formatGnot(balance) : "\u2014"} GNOT
            </strong>
          </div>
          <label htmlFor="lock-duration">Lock duration</label>
          <div className="lock-duration-input">
            <input
              id="lock-duration"
              inputMode="numeric"
              required
              value={minutes}
              onChange={(e) => {
                setMinutes(e.target.value);
                setError("");
              }}
              disabled={!ready}
              aria-describedby="lock-duration-help"
            />
            <span>minutes</span>
          </div>
          <div
            className="lock-duration-options"
            role="group"
            aria-label="Duration presets"
          >
            {[
              ["60", "1 hour"],
              ["1440", "1 day"],
              ["10080", "7 days"],
              ["43200", "30 days"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                disabled={!ready}
                aria-pressed={minutes === value}
                onClick={() => {
                  setMinutes(value);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="lock-field-help" id="lock-duration-help">
            Enter whole minutes, up to one year. Maturity uses the latest loaded
            chain time.
          </p>
          <div className="lock-maturity">
            <span>ESTIMATED MATURITY</span>
            <strong>
              {maturityLabel ??
                (loading ? "Loading chain time..." : "Enter a valid duration")}
            </strong>
            <p>The contract enforces the final maturity using chain time.</p>
          </div>
          {(error || exceedsBalance) && (
            <p className="lock-validation" role="alert">
              {error || "The amount exceeds your available wallet balance."}
            </p>
          )}
          <button
            className="lock-submit"
            disabled={!ready || !principal || !maturity || exceedsBalance}
          >
            Create lock with Adena <span aria-hidden="true">&#8599;</span>
          </button>
          <p className="lock-submit-help">
            {!account
              ? "Connect Adena in the navigation to continue."
              : loading
                ? "Refreshing your wallet and chain data."
                : !snapshot
                  ? "Refresh data to reconnect to the chain."
                  : "Review and approve the transaction in your wallet. Gas and storage deposits are additional."}
          </p>
        </form>
      </section>
      <aside className="lock-summary">
        <div className="lock-summary-heading">
          <span>YOUR NEW CLAIM</span>
          <span className="lock-network">
            <i /> Onyx testnet
          </span>
        </div>
        <div className="lock-summary-amount">
          <span>REDEEMABLE PRINCIPAL</span>
          <strong>
            <GnotAmount value={principal} />
          </strong>
          <p>The amount locked is the amount redeemable.</p>
        </div>
        <dl>
          <div>
            <dt>Asset</dt>
            <dd>Native testnet GNOT</dd>
          </div>
          <div>
            <dt>Ownership</dt>
            <dd>Connected wallet</dd>
          </div>
          <div>
            <dt>Transfer</dt>
            <dd>Full or partial claims</dd>
          </div>
          <div>
            <dt>Interest</dt>
            <dd>None</dd>
          </div>
        </dl>
        <div className="lock-next">
          <h3>What happens next?</h3>
          <ol>
            <li>Approve the GNOT deposit in Adena.</li>
            <li>Wait for confirmed execution on Onyx.</li>
            <li>Manage or list your claim from My claims.</li>
          </ol>
          <Link href="/claims">
            View my claims <span aria-hidden="true">&#8594;</span>
          </Link>
        </div>
      </aside>
    </div>
  );
}
