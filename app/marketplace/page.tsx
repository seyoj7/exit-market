"use client";

import { useState } from "react";
import Link from "next/link";
import { formatGnot } from "@/app/lib/amounts";
import {
  formatTimeRemaining,
  listingPricing,
  remainingSeconds,
} from "@/app/lib/pricing";
import type { Listing } from "@/types/chain";
import { useMarketSession } from "../components/market-context";
import "./page.css";

function listingStatus(listing: Listing, chainTime: string | undefined) {
  if (listing.status !== "active") return listing.status;
  const seconds = remainingSeconds(listing.maturity, chainTime);
  if (seconds === null) return "unavailable";
  return seconds === BigInt(0) ? "expired" : "active";
}

export default function MarketplacePage() {
  const { snapshot, account, loading, ready, submit, refresh } =
    useMarketSession();
  const [filter, setFilter] = useState("available");
  const [search, setSearch] = useState("");
  const [maturityFilter, setMaturityFilter] = useState("all");
  const [minimumDiscount, setMinimumDiscount] = useState("0");
  const hasFilters =
    search.trim() !== "" || maturityFilter !== "all" || minimumDiscount !== "0";
  const listings = snapshot?.listings ?? [];
  const available = listings.filter(
    (l) => listingStatus(l, snapshot?.time) === "active" && listingPricing(l)?.discount != null,
  );
  const visible = listings.filter((l) => {
    const status = listingStatus(l, snapshot?.time);
    const seconds = remainingSeconds(l.maturity, snapshot?.time);
    const pricing = listingPricing(l);
    const matches =
      filter === "all" ||
      (filter === "available" ? status === "active" : status !== "active");
    return (
      matches &&
      (maturityFilter === "all" ||
        (seconds !== null &&
          seconds > BigInt(0) &&
          seconds <= BigInt(maturityFilter) * BigInt(86400))) &&
      (minimumDiscount === "0" ||
        (pricing !== null &&
          pricing.discountBasisPoints !== null &&
          pricing.discountBasisPoints >= BigInt(minimumDiscount))) &&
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
        <div className="market-analytics-filters">
          <label>
            Maturity
            <select
              value={maturityFilter}
              onChange={(e) => setMaturityFilter(e.target.value)}
            >
              <option value="all">All maturities</option>
              <option value="7">Within 7 days</option>
              <option value="30">Within 30 days</option>
              <option value="90">Within 90 days</option>
            </select>
          </label>
          <label>
            Minimum discount
            <select
              value={minimumDiscount}
              onChange={(e) => setMinimumDiscount(e.target.value)}
            >
              <option value="0">Any price</option>
              <option value="500">5%</option>
              <option value="1000">10%</option>
              <option value="2000">20%</option>
            </select>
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
                <th scope="col">GROSS GAIN / RETURN</th>
                <th scope="col">MATURITY</th>
                <th scope="col">STATUS</th>
                <th scope="col">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((l) => {
                const status = listingStatus(l, snapshot?.time);
                const mine = l.seller === account?.address;
                const seconds = remainingSeconds(l.maturity, snapshot?.time);
                const pricing = listingPricing(l);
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
                      <strong>
                        {pricing ? formatGnot(l.amount) : "Unavailable"}
                      </strong>{" "}
                      <span className="market-unit">GNOT</span>
                    </td>
                    <td>
                      <strong>
                        {pricing ? formatGnot(l.price) : "Unavailable"}
                      </strong>{" "}
                      <span className="market-unit">GNOT</span>
                    </td>
                    <td>
                      <span
                        className={
                          pricing && BigInt(pricing.grossGain) >= BigInt(0)
                            ? "market-discount"
                            : "market-premium"
                        }
                      >
                        {pricing ? pricing.discount ?? "Above face value" : "Unavailable"}
                      </span>
                    </td>
                    <td>
                      <strong>
                        {pricing
                          ? `${formatGnot(pricing.grossGain)} GNOT`
                          : "Unavailable"}
                      </strong>
                      <small className="market-cell-note">
                        {pricing
                          ? `${pricing.grossReturn} on asking price, before fees`
                          : "Pricing data unavailable"}
                      </small>
                    </td>
                    <td>
                      <span>
                        {seconds === null ||
                        !Number.isFinite(
                          new Date(Number(l.maturity) * 1000).getTime(),
                        )
                          ? "Unavailable"
                          : new Date(
                              Number(l.maturity) * 1000,
                            ).toLocaleDateString(undefined, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                      </span>
                      <small className="market-cell-note">
                        {formatTimeRemaining(seconds)}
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
                            disabled={!ready || !pricing || pricing.discount === null}
                            title={
                              !account
                                ? "Connect Adena to buy a claim"
                                : pricing?.discount === null
                                  ? "Asking price exceeds face value"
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
                  : hasFilters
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
                  : hasFilters
                    ? "Try a different claim ID, maturity or minimum discount."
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
        Gross gain is face value minus asking price; discount divides that gain
        by face value, while gross return divides it by asking price. All
        figures are before gas and storage costs; returns are not annualized.
        Percentages truncate toward zero to two decimals. Time remaining uses
        the displayed chain block; refresh for updated timing. Filters apply to
        the loaded chain page.
      </p>
    </div>
  );
}
