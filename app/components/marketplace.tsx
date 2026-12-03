"use client";

import { useState } from "react";
import Link from "next/link";
import { formatGnot } from "@/app/lib/amounts";
import type { Snapshot, Listing } from "@/types/chain";
import type { Action, Account } from "@/app/lib/wallet";

type Props = {
  snapshot: Snapshot | null;
  account: Account | null;
  loading: boolean;
  ready: boolean;
  submit: (action: Action, label: string) => Promise<void>;
  refresh: (claimsCursor?: string, listingsCursor?: string) => Promise<void>;
};

function listingStatus(listing: Listing, now: bigint) {
  return listing.status === "active" && BigInt(listing.maturity) <= now
    ? "expired"
    : listing.status;
}

function discount(listing: Listing) {
  const basisPoints =
    ((BigInt(listing.amount) - BigInt(listing.price)) * BigInt(10000)) /
    BigInt(listing.amount);
  const absolute = basisPoints < BigInt(0) ? -basisPoints : basisPoints;
  return `${basisPoints < BigInt(0) ? "-" : ""}${absolute / BigInt(100)}.${(absolute % BigInt(100)).toString().padStart(2, "0")}%`;
}

export default function Marketplace({
  snapshot,
  account,
  loading,
  ready,
  submit,
  refresh,
}: Props) {
  const [filter, setFilter] = useState("available");
  const [search, setSearch] = useState("");
  const now = snapshot
    ? BigInt(Math.floor(Date.parse(snapshot.time) / 1000))
    : BigInt(0);
  const listings = snapshot?.listings ?? [];
  const available = listings.filter((l) => listingStatus(l, now) === "active");
  const visible = listings.filter((l) => {
    const status = listingStatus(l, now);
    const matches =
      filter === "all" ||
      (filter === "available" ? status === "active" : status !== "active");
    return (
      matches &&
      `claim #${l.claim} listing #${l.id}`.includes(search.trim().toLowerCase())
    );
  });

  return (
    <div className="marketplace-page">
      <div className="market-summary" aria-label="Marketplace summary">
        <article>
          <span>AVAILABLE ON THIS PAGE</span>
          <strong>{snapshot ? available.length : "\u2014"}</strong>
          <small>Claims open for purchase</small>
        </article>
        <article>
          <span>YOUR WALLET</span>
          <strong>
            {snapshot?.balance != null
              ? formatGnot(snapshot.balance)
              : "\u2014"}{" "}
            <small>GNOT</small>
          </strong>
          <small>
            {account ? "Available balance" : "Connect Adena to view balance"}
          </small>
        </article>
        <article>
          <span>PROTOCOL ESCROW</span>
          <strong>
            {snapshot ? formatGnot(snapshot.escrow) : "\u2014"}{" "}
            <small>GNOT</small>
          </strong>
          <small>Total held in the realm</small>
        </article>
      </div>
      <section
        className="market-card marketplace-listings"
        aria-labelledby="listings-heading"
        aria-busy={loading}
      >
        <div className="card-heading">
          <div>
            <h2 id="listings-heading">Claim listings</h2>
            <p>Compare the price today with the GNOT redeemable at maturity.</p>
          </div>
          <span className="market-chain-state">
            <span className="status-dot" />
            {loading
              ? "Updating"
              : snapshot
                ? `Block ${snapshot.height}`
                : "Chain unavailable"}
          </span>
        </div>
        <div className="market-controls">
          <div
            className="market-filters"
            role="group"
            aria-label="Filter listings"
          >
            {[
              ["available", "Available"],
              ["history", "History"],
              ["all", "All listings"],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
                {value === "available" && snapshot && (
                  <span>{available.length}</span>
                )}
              </button>
            ))}
          </div>
          <label className="market-search">
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              aria-label="Search claim or listing ID"
              placeholder="Search claim or listing ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">CLAIM / LISTING</th>
                <th scope="col">FACE VALUE</th>
                <th scope="col">ASKING PRICE</th>
                <th scope="col">DISCOUNT</th>
                <th scope="col">MATURITY</th>
                <th scope="col">STATUS</th>
                <th scope="col">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((l) => {
                const status = listingStatus(l, now);
                const mine = l.seller === account?.address;
                const seconds = BigInt(l.maturity) - now;
                const days = (seconds + BigInt(86399)) / BigInt(86400);
                return (
                  <tr key={l.id}>
                    <td>
                      <div className="market-asset">
                        <span className="market-asset-icon" aria-hidden="true">
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.7"
                          >
                            <rect x="5" y="3" width="14" height="18" rx="3" />
                            <path d="M9 8h6M9 12h6M9 16h3" />
                          </svg>
                        </span>
                        <div>
                          <strong>Claim #{l.claim}</strong>
                          <small>
                            Listing #{l.id}
                            {mine ? " / Yours" : ""}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong>{formatGnot(l.amount)}</strong>{" "}
                      <span className="market-unit">GNOT</span>
                    </td>
                    <td>
                      <strong>{formatGnot(l.price)}</strong>{" "}
                      <span className="market-unit">GNOT</span>
                    </td>
                    <td>
                      <span
                        className={
                          BigInt(l.price) <= BigInt(l.amount)
                            ? "market-discount"
                            : "market-premium"
                        }
                      >
                        {discount(l)}
                      </span>
                    </td>
                    <td>
                      <span>
                        {new Date(Number(l.maturity) * 1000).toLocaleDateString(
                          undefined,
                          { day: "numeric", month: "short", year: "numeric" },
                        )}
                      </span>
                      <small className="market-cell-note">
                        {seconds <= BigInt(0)
                          ? "Maturity reached"
                          : seconds < BigInt(86400)
                            ? "Less than a day"
                            : `${days} days remaining`}
                      </small>
                    </td>
                    <td>
                      <span className={`market-status market-status-${status}`}>
                        {status}
                      </span>
                    </td>
                    <td>
                      <div className="market-row-actions">
                        {status === "active" && !mine && (
                          <button
                            disabled={!ready}
                            title={
                              !account
                                ? "Connect Adena to buy a claim"
                                : undefined
                            }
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
                            Buy claim
                          </button>
                        )}
                        {(status === "active" || status === "expired") &&
                          mine && (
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
                              Cancel listing
                            </button>
                          )}
                        {status === "expired" && !mine && (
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
                        {status !== "active" && status !== "expired" && (
                          <span className="market-closed">Closed</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {visible.length === 0 && (
          <div className="market-empty" role="status">
            <div className="market-empty-icon" aria-hidden="true">
              <svg
                width="24"
                height="24"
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
              {loading
                ? "Loading listings"
                : !snapshot
                  ? "Listings unavailable"
                  : search
                    ? "No matching listings"
                    : filter === "available"
                      ? "No available claims on this page"
                      : "No listings in this view"}
            </h3>
            <p>
              {loading
                ? "Reading the latest confirmed chain state."
                : !snapshot
                  ? "Refresh the page data to try the connection again."
                  : search
                    ? "Try a different claim or listing ID."
                    : "Choose another filter, browse the next page, or list a claim of your own."}
            </p>
            {snapshot && (
              <Link href="/claims">
                List a claim <span aria-hidden="true">&#8599;</span>
              </Link>
            )}
          </div>
        )}
        <div className="card-footer">
          <span>
            {snapshot
              ? `${visible.length} shown / ${listings.length} listings on this chain page`
              : "Waiting for chain data"}
          </span>
          <div className="market-pagination">
            <button
              className="text-button"
              disabled={loading || !snapshot || snapshot.listingsCursor === "0"}
              onClick={() => void refresh(snapshot!.claimsCursor, "0")}
            >
              First page
            </button>
            <button
              className="text-button"
              disabled={loading || !snapshot || listings.length < 100}
              onClick={() =>
                void refresh(snapshot!.claimsCursor, listings.at(-1)!.id)
              }
            >
              Next page <span aria-hidden="true">&#8594;</span>
            </button>
          </div>
        </div>
      </section>
      <p className="market-price-note">
        Discount compares the asking price with face value before gas and
        storage costs. It is not an interest rate. Filters apply to the loaded
        chain page.
      </p>
    </div>
  );
}
