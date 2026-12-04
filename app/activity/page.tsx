"use client";

import { useState } from "react";
import Link from "next/link";
import { useMarketSession } from "../components/market-context";
import { chain, transactionHash } from "@/app/lib/wallet";
import { useActivity } from "@/app/hooks/use-activity";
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
  const history = useActivity(account?.address, operations);
  const owned = history.operations;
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
          [
            "LOADED ACTIVITY",
            owned.length,
            "Wallet requests and loaded history",
          ],
          [
            "AWAITING COMPLETION",
            pending.length,
            "Wallet approval or chain inclusion",
          ],
          ["CONFIRMED", confirmed.length, "Confirmed in loaded history"],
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
              Your wallet’s ExitMarket transactions, including previous sessions
              and incoming claim sales.
            </p>
          </div>
          <button
            className="activity-refresh"
            disabled={!account || history.loading}
            onClick={history.refresh}
          >
            {history.loading ? "Loading..." : "Refresh history"}
          </button>
        </div>
        <div
          className="activity-filters"
          role="group"
          aria-label="Filter activity"
        >
          {[
            ["all", "All activity"],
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
        <div
          className="activity-scroll"
          role="region"
          aria-label="Transaction list"
          tabIndex={0}
        >
          {history.error && (
            <p className="activity-history-error" role="alert">
              Could not load history: {history.error} Use Refresh history to
              retry.
            </p>
          )}
          {history.loading && (
            <p className="activity-history-status" role="status">
              Loading transaction history...
            </p>
          )}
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
                      ) : item.state === "failed" ||
                        item.state === "rejected" ? (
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
                    <div className="activity-entry-meta">
                      <time dateTime={item.submittedAt}>
                        {new Date(item.submittedAt).toLocaleString()}
                      </time>
                      {item.hash && (
                        <code
                          className="activity-hash"
                          title={item.hash}
                          aria-label={`Transaction hash ${item.hash}`}
                        >
                          {item.hash.slice(0, 8)}…{item.hash.slice(-6)}
                        </code>
                      )}
                      {item.height && (
                        <span className="activity-block">
                          Block {item.height}
                        </span>
                      )}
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
                        {(item.state === "confirmed" ||
                          item.state === "failed") &&
                          item.hash && (
                            <a
                              href={`${chain.rpc.replace(/\/$/, "")}/tx?hash=${encodeURIComponent(transactionHash(item.hash).base64)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View transaction{" "}
                              <span aria-hidden="true">&#8599;</span>
                            </a>
                          )}
                      </div>
                    </div>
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
                    {item.error && (
                      <p className="activity-error">{item.error}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : !history.loading && !history.error ? (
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
                    : "No activity in this view"}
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
          ) : null}
          {history.nextCursor && (
            <div className="activity-pagination">
              <button disabled={history.loading} onClick={history.loadMore}>
                {history.loading ? "Loading..." : "Load older transactions"}
              </button>
            </div>
          )}
        </div>
        <div className="activity-panel-footer">
          History includes this wallet’s transactions with ExitMarket. Load
          older transactions to see more. Recent transactions may take a moment
          to appear. Wallet approvals and rejected requests are tracked
          separately from on-chain transactions.
        </div>
      </section>
    </div>
  );
}
