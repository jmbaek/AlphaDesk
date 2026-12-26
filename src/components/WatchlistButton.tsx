"use client";

import { useState } from "react";
import { apiPost } from "@/lib/fetch-json";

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
      await apiPost("/api/watchlist", { action: on ? "remove" : "add", symbol });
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
