"use client";

import { useState } from "react";

export function WatchlistButton({
  symbol,
  watched,
}: {
  symbol: string;
  watched: boolean;
}) {
  const [on, setOn] = useState(watched);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: on ? "remove" : "add", symbol }),
      });
      if (!response.ok) {
        let payload: { error?: string } = {};
        try {
          payload = (await response.json()) as { error?: string };
        } catch {
          // ignore
        }
        throw new Error(payload.error || `Watchlist update failed (${response.status})`);
      }
      setOn(!on);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Watchlist update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className={on ? "btn-ghost" : "btn"} onClick={toggle} disabled={busy}>
        {busy ? "Saving…" : on ? "On watchlist" : "Add to watchlist"}
      </button>
      {error && <div className="mt-1 text-xs text-[var(--down)]">{error}</div>}
    </div>
  );
}
