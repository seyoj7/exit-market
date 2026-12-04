"use client";

import { useState } from "react";
import Link from "next/link";
import { useMarketSession } from "../components/market-context";
import { chain } from "@/app/lib/wallet";
import "./page.css";

const labels = {
  signature: "Awaiting approval",
  pending: "Pending",
  confirmed: "Confirmed",
  rejected: "Rejected",
  failed: "Failed",
};

export default function ActivityPage() {
  const { account, operations, checking, confirm } = useMarketSession();
  const [filter, setFilter] = useState("all");
  const owned = operations.filter((item) => item.account === account?.address);
  const pending = owned.filter(
    (item) => item.state === "signature" || item.state === "pending",
  );
  const confirmed = owned.filter((item) => item.state === "confirmed");
  const visible = owned.filter(
    (item) =>
      filter === "all" ||
      (filter === "pending"
        ? item.state === "pending" || item.state === "signature"
        : filter === "confirmed"
          ? item.state === "confirmed"
          : item.state === "rejected" || item.state === "failed"),
  );
  return (
    <div className="activity-page">
      <div className="activity-summary">
        {[
          ["SESSION REQUESTS", owned.length, "Requests from this wallet"],
          [
            "AWAITING COMPLETION",
            pending.length,
            "Wallet approval or chain inclusion",
          ],
          ["CONFIRMED", confirmed.length, "Successfully executed on-chain"],
        ].map(([label, count, description]) => (
          <article key={String(label)}>
            <span>{label}</span>
            <strong>{account ? count : "\u2014"}</strong>
            <p>{description}</p>
          </article>
        ))}
      </div>
      <section className="activity-panel" aria-labelledby="activity-heading">
        <div className="activity-panel-heading">
          <div>
            <h2 id="activity-heading">Transaction activity</h2>
            <p>
              Requests submitted by this wallet during the current session.
              Reloading clears this list.
            </p>
          </div>
          <span className="activity-session-tag">Session only</span>
        </div>
        <div
          className="activity-filters"
          role="group"
          aria-label="Filter activity"
        >
          {[
            ["all", "All requests"],
            ["pending", "Pending"],
            ["confirmed", "Confirmed"],
            ["unsuccessful", "Unsuccessful"],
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
        {visible.length > 0 ? (
          <div className="activity-list" aria-live="polite">
            {visible.map((item) => (
              <article key={item.id} className="activity-entry">
                <div
                  className={`activity-state-icon state-${item.state}`}
                  aria-hidden="true"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {item.state === "confirmed" ? (
                      <path d="m5 12 4 4L19 6" />
                    ) : item.state === "failed" || item.state === "rejected" ? (
                      <path d="m7 7 10 10M7 17 17 7" />
                    ) : (
                      <>
                        <circle cx="12" cy="12" r="8" />
                        <path d="M12 7v5l3 2" />
                      </>
                    )}
                  </svg>
                </div>
                <div className="activity-entry-body">
                  <div className="activity-entry-heading">
                    <h3>{item.label}</h3>
                    <span className={`activity-state state-${item.state}`}>
                      {labels[item.state]}
                    </span>
                  </div>
                  <time dateTime={item.submittedAt}>
                    {new Date(item.submittedAt).toLocaleString()}
                  </time>
                  {item.hash && (
                    <div className="activity-hash">
                      <span>TRANSACTION HASH</span>
                      <code>{item.hash}</code>
                    </div>
                  )}
                  {item.height && (
                    <p className="activity-block">
                      {item.state === "confirmed" ? "Confirmed" : "Included"} in
                      block {item.height}
                    </p>
                  )}
                  {item.state === "signature" && (
                    <p className="activity-explanation">
                      Review this request in Adena. No transaction has been
                      broadcast yet.
                    </p>
                  )}
                  {item.state === "pending" && (
                    <p className="activity-explanation">
                      Broadcast to the network. Successful execution has not
                      been confirmed.
                    </p>
                  )}
                  {item.state === "rejected" && (
                    <p className="activity-explanation">
                      The wallet request was rejected.
                    </p>
                  )}
                  {item.error && <p className="activity-error">{item.error}</p>}
                  <div className="activity-entry-actions">
                    {item.state === "pending" && item.hash && (
                      <button
                        disabled={checking}
                        onClick={() => void confirm(item.hash!, item.label)}
                      >
                        {checking
                          ? "Checking confirmation..."
                          : "Check confirmation"}
                      </button>
                    )}
                    {(item.state === "confirmed" || item.state === "failed") &&
                      item.hash && (
                        <a
                          href={`${chain.rpc.replace(/\/$/, "")}/tx?hash=${encodeURIComponent(`0x${item.hash}`)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View transaction{" "}
                          <span aria-hidden="true">&#8599;</span>
                        </a>
                      )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="activity-empty">
            <div className="activity-empty-icon" aria-hidden="true">
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <circle cx="12" cy="12" r="8" />
                <path d="M12 7v5l3 2" />
              </svg>
            </div>
            <h3>
              {!account
                ? "Connect your wallet to view activity"
                : filter === "all"
                  ? "Your next move starts here"
                  : "No requests in this view"}
            </h3>
            <p>
              {!account
                ? "Connect Adena in the navigation to see requests for your wallet."
                : "Create a lock, list a claim, or buy a listing. Its progress will appear here."}
            </p>
            <Link href="/create">
              Create a lock <span aria-hidden="true">&#8599;</span>
            </Link>
          </div>
        )}
        <div className="activity-panel-footer">
          Wallet requests are distinct from confirmed transactions. This page
          does not include historical transactions from previous sessions.
        </div>
      </section>
    </div>
  );
}
