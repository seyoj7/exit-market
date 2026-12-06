"use client";

import { useRef, useState } from "react";
import GnotAmount from "../components/gnot-amount";
import Link from "next/link";
import { useMarketSession } from "../components/market-context";
import "./page.css";
import {
  assertListingPrice,
  formatGnot,
  positiveInteger,
  toUgnot,
} from "@/app/lib/amounts";
import type { Claim } from "@/types/chain";

function date(value: string) {
  return new Date(Number(value) * 1000).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ClaimsPage() {
  const session = useMarketSession();
  // Remount the local form when ownership changes; never reuse another wallet's selection.
  return (
    <ClaimsContent
      key={session.account?.address ?? "disconnected"}
      {...session}
    />
  );
}

function ClaimsContent({
  account,
  snapshot,
  loading,
  ready,
  submit,
  refresh,
}: ReturnType<typeof useMarketSession>) {
  const [filter, setFilter] = useState("all");
  const [claimId, setClaimId] = useState("");
  const [amount, setAmount] = useState("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState("");
  const formRef = useRef<HTMLSelectElement>(null);
  const now = snapshot
    ? BigInt(Math.floor(Date.parse(snapshot.time) / 1000))
    : BigInt(0);
  const owned =
    snapshot?.claims.filter((c) => c.owner === account?.address) ?? [];
  const active = owned.filter((c) => c.status === "active");
  const eligible = active.filter(
    (c) => BigInt(c.maturity) > now && BigInt(c.amount) > BigInt(c.reserved),
  );
  const redeemable = active.filter(
    (c) => BigInt(c.maturity) <= now && BigInt(c.reserved) === BigInt(0),
  );
  const total = active.reduce((sum, c) => sum + BigInt(c.amount), BigInt(0));
  const reserved = active.reduce(
    (sum, c) => sum + BigInt(c.reserved),
    BigInt(0),
  );
  const redeemableTotal = redeemable.reduce(
    (sum, c) => sum + BigInt(c.amount),
    BigInt(0),
  );
  const listings =
    snapshot?.listings.filter((l) => l.seller === account?.address) ?? [];
  const selected = eligible.find((c) => c.id === claimId);
  const available = selected
    ? BigInt(selected.amount) - BigInt(selected.reserved)
    : BigInt(0);
  const visible = owned.filter(
    (c) =>
      filter === "all" ||
      (filter === "redeemable"
        ? redeemable.some((r) => r.id === c.id)
        : c.status === "active"),
  );
  const hasData = Boolean(account && snapshot);
  let priceAboveFace = false;
  try {
    priceAboveFace = BigInt(toUgnot(price)) > BigInt(toUgnot(amount));
  } catch {
    /* Incomplete input is validated on submission. */
  }
  const priceError = priceAboveFace
    ? "Asking price cannot exceed the listed face amount (minimum discount: 0%)."
    : "";

  function selectClaim(claim: Claim) {
    setClaimId(claim.id);
    setAmount(
      formatGnot((BigInt(claim.amount) - BigInt(claim.reserved)).toString()),
    );
    setPrice("");
    setError("");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    formRef.current?.focus({ preventScroll: true });
  }

  function list(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!ready) return;
    try {
      if (!selected)
        throw new Error("Choose an active claim that has not matured.");
      const face = toUgnot(amount);
      const ask = toUgnot(price);
      if (BigInt(face) > available)
        throw new Error(
          "Face amount exceeds the unreserved amount of this claim.",
        );
      assertListingPrice(face, ask);
      void submit(
        {
          name: "CreateListing",
          claim: positiveInteger(selected.id),
          amount: face,
          price: ask,
        },
        `List claim #${selected.id}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the listing details.");
    }
  }

  return (
    <div className="my-claims-page">
      <div className="claims-summary" aria-label="Owned claims summary">
        {[
          ["ACTIVE PRINCIPAL", total, "GNOT held in your active claims"],
          ["RESERVED", reserved, "GNOT reserved by your listings"],
          ["REDEEMABLE", redeemableTotal, "GNOT eligible for redemption"],
        ].map(([label, value, description]) => (
          <article key={String(label)}>
            <span>{String(label)}</span>
            <strong>
              <GnotAmount value={hasData ? String(value) : null} />
            </strong>
            <p>{String(description)}</p>
          </article>
        ))}
      </div>
      <div className="claims-scope">
        Balances and claims reflect the loaded chain page.
        {snapshot && <span>Block {snapshot.height}</span>}
      </div>
      <div className="claims-workspace">
        <section
          className="claims-panel claims-owned"
          aria-labelledby="owned-heading"
          aria-busy={loading}
        >
          <div className="claims-panel-heading">
            <div>
              <h2 id="owned-heading">
                Your claims{" "}
                <span className="claims-count">
                  {hasData ? owned.length : "\u2014"}
                </span>
              </h2>
              <p>Manage ownership, reservations, and maturity.</p>
            </div>
            <Link className="claims-create-link" href="/create">
              Create a lock <span aria-hidden="true">&#8599;</span>
            </Link>
          </div>
          <div
            className="claims-tabs"
            role="group"
            aria-label="Filter owned claims"
          >
            {[
              ["all", "All claims"],
              ["active", "Active"],
              ["redeemable", "Redeemable"],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {hasData && visible.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">CLAIM</th>
                    <th scope="col">PRINCIPAL</th>
                    <th scope="col">MATURITY</th>
                    <th scope="col">STATUS / ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((c) => {
                    const matured = BigInt(c.maturity) <= now;
                    const canList = eligible.some((e) => e.id === c.id);
                    const canRedeem = redeemable.some((r) => r.id === c.id);
                    return (
                      <tr key={c.id}>
                        <td>
                          <strong>Claim #{c.id}</strong>
                          <small className="claims-cell-note">
                            Position #{c.position}
                          </small>
                        </td>
                        <td>
                          <strong>
                            {formatGnot(c.amount)}{" "}
                            <span className="claims-unit">GNOT</span>
                          </strong>
                          <small className="claims-cell-note">
                            {formatGnot(c.reserved)} reserved
                          </small>
                        </td>
                        <td>
                          {date(c.maturity)}
                          <small className="claims-cell-note">
                            {matured
                              ? "Maturity reached"
                              : "Locked until maturity"}
                          </small>
                        </td>
                        <td>
                          <div className="claims-actions">
                            <span
                              className={`claims-status ${canRedeem ? "is-ready" : c.status !== "active" ? "is-closed" : ""}`}
                            >
                              {c.status !== "active"
                                ? c.status
                                : canRedeem
                                  ? "Redeemable"
                                  : matured
                                    ? "Reserved"
                                    : "Locked"}
                            </span>
                            {canList && (
                              <button
                                className="claims-button claims-button-secondary"
                                disabled={!ready}
                                onClick={() => selectClaim(c)}
                              >
                                List claim
                              </button>
                            )}
                            {canRedeem && (
                              <button
                                className="claims-button"
                                disabled={!ready}
                                onClick={() =>
                                  void submit(
                                    { name: "Redeem", claim: c.id },
                                    `Redeem claim #${c.id}`,
                                  )
                                }
                              >
                                Redeem
                              </button>
                            )}
                          </div>
                          {c.status === "active" &&
                            matured &&
                            BigInt(c.reserved) > BigInt(0) && (
                              <small className="claims-cell-note">
                                Cancel listings to redeem
                              </small>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="claims-empty" role="status">
              <div className="claims-empty-icon" aria-hidden="true">
                <svg
                  width="25"
                  height="25"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <rect x="5" y="3" width="14" height="18" rx="3" />
                  <path d="M9 8h6M9 12h6M9 16h3" />
                </svg>
              </div>
              <h3>
                {!account
                  ? "Your claims start here"
                  : loading
                    ? "Loading your claims"
                    : !snapshot
                      ? "Claims unavailable"
                      : filter === "redeemable"
                        ? "No redeemable claims on this page"
                        : "No matching claims on this page"}
              </h3>
              <p>
                {!account
                  ? "Connect Adena in the navigation to view and manage your claims."
                  : loading
                    ? "Reading ownership from the latest chain state."
                    : !snapshot
                      ? "Refresh data to try the connection again."
                      : "Browse another chain page or create a new lock to get started."}
              </p>
              {account && snapshot && (
                <Link href="/create">
                  Create a lock <span aria-hidden="true">&#8599;</span>
                </Link>
              )}
            </div>
          )}
          <div className="claims-pagination">
            <span>
              {hasData
                ? `${visible.length} owned claims shown`
                : "Connect your wallet to view ownership"}
            </span>
            <div>
              <button
                disabled={
                  !account ||
                  loading ||
                  !snapshot ||
                  snapshot.claimsCursor === "0"
                }
                onClick={() => void refresh("0", snapshot!.listingsCursor)}
              >
                First page
              </button>
              <button
                disabled={
                  !account ||
                  loading ||
                  !snapshot ||
                  snapshot.claims.length < 100
                }
                onClick={() =>
                  void refresh(
                    snapshot!.claims.at(-1)!.id,
                    snapshot!.listingsCursor,
                  )
                }
              >
                Next claims page <span aria-hidden="true">&#8594;</span>
              </button>
            </div>
          </div>
        </section>
        <section
          className="claims-panel claims-list-form"
          aria-labelledby="list-heading"
        >
          <div className="claims-panel-heading">
            <div>
              <div className="claims-eyebrow">ACCESS LIQUIDITY</div>
              <h2 id="list-heading">List a claim</h2>
              <p>Sell part or all of an unreserved claim.</p>
            </div>
          </div>
          <form onSubmit={list}>
            <label>
              Owned claim
              <select
                ref={formRef}
                value={claimId}
                onChange={(e) => {
                  setClaimId(e.target.value);
                  setAmount("");
                  setPrice("");
                  setError("");
                }}
                disabled={!ready || eligible.length === 0}
                required
              >
                <option value="">Select an eligible claim</option>
                {eligible.map((c) => (
                  <option key={c.id} value={c.id}>
                    Claim #{c.id} /{" "}
                    {formatGnot(
                      (BigInt(c.amount) - BigInt(c.reserved)).toString(),
                    )}{" "}
                    GNOT available
                  </option>
                ))}
              </select>
            </label>
            <div className="claims-available">
              <span>Available to list</span>
              <strong>
                {selected ? formatGnot(available.toString()) : "\u2014"} GNOT
              </strong>
            </div>
            <label>
              <span className="claims-label-row">
                Face amount
                <button
                  type="button"
                  disabled={!ready || !selected}
                  onClick={() => setAmount(formatGnot(available.toString()))}
                >
                  Use max
                </button>
              </span>
              <span className="claims-input">
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  value={amount}
                  disabled={!ready || !selected}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError("");
                  }}
                />
                <span>GNOT</span>
              </span>
            </label>
            <label>
              Total asking price
              <span className="claims-input">
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  value={price}
                  aria-invalid={priceAboveFace}
                  disabled={!ready || !selected}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setError("");
                  }}
                />
                <span>GNOT</span>
              </span>
            </label>
            {selected && (
              <div className="claims-form-maturity">
                <span>Original maturity</span>
                <strong>{date(selected.maturity)}</strong>
              </div>
            )}
            {(priceError || error) && (
              <p className="claims-form-error" role="alert">
                {priceError || error}
              </p>
            )}
            <p className="claims-form-help">
              {!account
                ? "Connect Adena to list a claim."
                : !snapshot
                  ? "Chain data is required to create a listing."
                  : eligible.length === 0
                    ? "Only active, unmatured claims with an unreserved balance can be listed."
                    : "Asking price must not exceed face amount. The face amount is reserved until sold, cancelled, or released."}
            </p>
            <button
              className="claims-button claims-submit"
              disabled={!ready || !selected || priceAboveFace}
            >
              List with Adena <span aria-hidden="true">&#8599;</span>
            </button>
          </form>
        </section>
      </div>
      <section
        className="claims-panel claims-listings"
        aria-labelledby="your-listings-heading"
        aria-busy={loading}
      >
        <div className="claims-panel-heading">
          <div>
            <h2 id="your-listings-heading">Your listings</h2>
            <p>Cancel an open listing or release an expired reservation.</p>
          </div>
        </div>
        {hasData && listings.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">LISTING / CLAIM</th>
                  <th scope="col">FACE VALUE</th>
                  <th scope="col">ASKING PRICE</th>
                  <th scope="col">STATUS</th>
                  <th scope="col">ACTION</th>
                </tr>
              </thead>
              <tbody>
                {listings.map((l) => {
                  const status =
                    l.status === "active" && BigInt(l.maturity) <= now
                      ? "expired"
                      : l.status;
                  return (
                    <tr key={l.id}>
                      <td>
                        <strong>Listing #{l.id}</strong>
                        <small className="claims-cell-note">
                          Claim #{l.claim}
                        </small>
                      </td>
                      <td>{formatGnot(l.amount)} GNOT</td>
                      <td>{formatGnot(l.price)} GNOT</td>
                      <td>
                        <span
                          className={`claims-status ${status !== "active" ? "is-closed" : ""}`}
                        >
                          {status}
                        </span>
                      </td>
                      <td>
                        {status === "active" || status === "expired" ? (
                          <button
                            className="claims-button claims-button-secondary"
                            disabled={!ready}
                            onClick={() =>
                              void submit(
                                status === "expired"
                                  ? { name: "ExpireListing", listing: l.id }
                                  : { name: "CancelListing", listing: l.id },
                                status === "expired"
                                  ? `Release listing #${l.id}`
                                  : `Cancel listing #${l.id}`,
                              )
                            }
                          >
                            {status === "expired"
                              ? "Release reservation"
                              : "Cancel listing"}
                          </button>
                        ) : (
                          <span className="claims-cell-note">Closed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="claims-listings-empty" role="status">
            {!account
              ? "Connect Adena to view your listings."
              : loading
                ? "Loading your listings..."
                : !snapshot
                  ? "Listing data is unavailable. Refresh to try again."
                  : "No listings owned by this wallet on the current chain page."}
          </div>
        )}
        <div className="claims-pagination">
          <span>Listings on the loaded chain page</span>
          <div>
            <button
              disabled={
                !account ||
                loading ||
                !snapshot ||
                snapshot.listingsCursor === "0"
              }
              onClick={() => void refresh(snapshot!.claimsCursor, "0")}
            >
              First page
            </button>
            <button
              disabled={
                !account ||
                loading ||
                !snapshot ||
                snapshot.listings.length < 100
              }
              onClick={() =>
                void refresh(
                  snapshot!.claimsCursor,
                  snapshot!.listings.at(-1)!.id,
                )
              }
            >
              Next listings page <span aria-hidden="true">&#8594;</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
