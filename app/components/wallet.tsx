"use client";

import { useEffect, useRef, useState } from "react";
import { connectWallet, getAccount } from "@/app/lib/wallet";
import type { Account } from "@/app/lib/wallet";

type WalletProps = {
  busy: boolean;
  onAccountChange: (account: Account | null) => void;
};

export default function Wallet({ busy, onAccountChange }: WalletProps) {
  const [account, setAccount] = useState<Account | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const current = useRef<Account | null>(null);
  const mounted = useRef(true);
  const establishing = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!account) return;
    let active = true;
    let checking = false;
    let refreshRequested = false;
    let queued = false;
    let revision = 0;
    const check = async (forceRefresh = false) => {
      refreshRequested ||= forceRefresh;
      if (forceRefresh) revision++;
      if (checking) {
        queued ||= forceRefresh;
        return;
      }
      if (!current.current) return;
      if (!window.adena) {
        current.current = null;
        setAccount(null);
        onAccountChange(null);
        setError("Adena is unavailable. Reconnect your wallet.");
        return;
      }
      checking = true;
      const version = revision;
      const force = refreshRequested;
      refreshRequested = false;
      try {
        const next = await getAccount(window.adena);
        if (!active || !current.current || version !== revision) return;
        if (force || next.address !== current.current.address) {
          current.current = next;
          setAccount(next);
          setError("");
          onAccountChange(next);
        }
      } catch (e) {
        if (active && version === revision) {
          current.current = null;
          setAccount(null);
          onAccountChange(null);
          setError(e instanceof Error ? e.message : "Wallet disconnected.");
        }
      } finally {
        checking = false;
        if (active && queued) {
          queued = false;
          void check();
        }
      }
    };
    const changed = () => {
      // Clear the page's previous account and reads before checking Adena.
      onAccountChange(null);
      void check(true);
    };
    const focused = () => {
      void check();
    };
    window.addEventListener("ADENA_CHANGED_ACCOUNT", changed);
    window.addEventListener("ADENA_CHANGED_NETWORK", changed);
    window.addEventListener("focus", focused);
    const interval = setInterval(focused, 5000);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("ADENA_CHANGED_ACCOUNT", changed);
      window.removeEventListener("ADENA_CHANGED_NETWORK", changed);
      window.removeEventListener("focus", focused);
    };
  }, [account, onAccountChange]);

  async function connect() {
    if (establishing.current) return;
    establishing.current = true;
    setConnecting(true);
    setError("");
    try {
      if (!window.adena)
        throw new Error(
          "Adena is unavailable. Install the browser extension, unlock it, and reload this page.",
        );
      const next = await connectWallet(window.adena);
      if (!mounted.current) return;
      current.current = next;
      setAccount(next);
      onAccountChange(next);
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : "Wallet connection failed.");
    } finally {
      establishing.current = false;
      if (mounted.current) setConnecting(false);
    }
  }

  function disconnect() {
    if (busy) return;
    current.current = null;
    setAccount(null);
    setMenuOpen(false);
    setError("");
    onAccountChange(null);
  }
  return (
    <div className="wallet">
      {account ? (
        <div className="wallet-menu">
          <button
            className="wallet-address"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-expanded={menuOpen}
            aria-haspopup="true"
          >
            {account.address.slice(0, 5)}...{account.address.slice(-4)}{" "}
            <span className="wallet-chevron" aria-hidden="true" />
          </button>
          {menuOpen && (
            <button
              className="wallet-disconnect"
              disabled={busy}
              onClick={disconnect}
            >
              Disconnect
            </button>
          )}
        </div>
      ) : (
        <button
          className="wallet-connect"
          onClick={() => void connect()}
          disabled={connecting}
        >
          {connecting ? "Connecting..." : "Connect Adena"}
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
