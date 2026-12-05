"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ActivityOperation } from "@/types/activity";
import { unresolvedActivity } from "@/app/lib/activity";
import { transactionUrl } from "@/app/lib/wallet";

type Props = {
  account?: string;
  latest: ActivityOperation | null;
  operations: ActivityOperation[];
  checking: boolean;
  confirm: (hash: string) => Promise<void>;
};

export default function TransactionStatus({
  account,
  latest,
  operations,
  checking,
  confirm,
}: Props) {
  const [dismissed, setDismissed] = useState<ActivityOperation | null>(null);
  const current = latest?.account === account ? latest : null;
  const pending = unresolvedActivity(operations, account);
  const visible = current !== dismissed ? current : null;

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setDismissed(current), 5000);
    return () => clearTimeout(timer);
  }, [current]);

  if (!visible && pending.length === 0) return null;
  return (
    <section role="status" className="operation">
      {visible && (
        <>
          <strong>
            {visible.label}:{" "}
            {visible.state === "signature"
              ? "awaiting wallet approval"
              : visible.state}
          </strong>
          {visible.height && <span> &middot; Block {visible.height}</span>}
          {visible.hash && (
            <p>
              <code>{visible.hash}</code>
            </p>
          )}
          {visible.error && <p>{visible.error}</p>}
          {visible.state === "confirmed" && visible.hash && (
            <p>
              <a
                href={transactionUrl(visible.hash)}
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
        </>
      )}
      {pending.length > 0 && (
        <>
          <p>
            A wallet request is awaiting approval or confirmation. Check its
            status in <Link href="/activity">Activity</Link> before submitting
            another transaction.
          </p>
          {pending.map(
            ({ id, label, hash }) =>
              hash && (
                <button
                  key={id}
                  className="secondary"
                  disabled={checking}
                  onClick={() => void confirm(hash)}
                >
                  Check {label} ({hash.slice(0, 8)})
                </button>
              ),
          )}
        </>
      )}
    </section>
  );
}
