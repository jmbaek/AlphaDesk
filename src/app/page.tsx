"use client";

import { useCallback, useEffect, useState } from "react";
import { MarketTables } from "@/components/MarketTables";
import { SectorHeatmap } from "@/components/SectorHeatmap";
import { fetchJson } from "@/lib/fetch-json";
import { formatDateTime, formatPercent, formatPrice, signedClass } from "@/lib/format";
import type { MarketPayload } from "@/lib/market";

const AUTO_REFRESH_MS = 60 * 1000;

export default function HomePage() {
  const [data, setData] = useState<MarketPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMarket = useCallback(async (force = false) => {
    setRefreshing(true);
    try {
      const url = force ? "/api/market?refresh=1" : "/api/market";
      const payload = await fetchJson<MarketPayload>(url, undefined, 45000);
      setData(payload);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load market data");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadMarket(false);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadMarket(false);
      }
    }, AUTO_REFRESH_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [loadMarket]);

  if (error && !data) {
    return (
      <div className="mx-auto max-w-[1320px] px-6 py-10">
        <div className="text-[var(--down)]">{error}</div>
        <button
          type="button"
          className="btn-ghost mt-3 text-xs"
          onClick={() => void loadMarket(true)}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[1320px] px-6 py-10 text-sm muted">
        Loading live market desk…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl">Market</h1>
          <p className="mt-1 text-sm muted">
            Research desk with live quotes, Quant ratings, dividend grades, and notes.
            {data.marketUpdatedAt
              ? ` Live quotes as of ${formatDateTime(data.marketUpdatedAt)}.`
              : ""}
            {data.universeUpdatedAt
              ? ` Quant ranks as of ${formatDateTime(data.universeUpdatedAt)}.`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!data.universeReady && (
            <div className="text-sm text-[var(--hold)]">
              No daily Quant snapshot yet.
            </div>
          )}
          <button
            type="button"
            className="btn-ghost text-xs"
            onClick={() => void loadMarket(true)}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 text-xs text-[var(--down)]">
          Refresh warning: {error}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {data.indices.map((item) => (
          <div key={item.symbol} className="panel px-3 py-3">
            <div className="text-[11px] uppercase tracking-[0.08em] muted">{item.name}</div>
            <div className="mt-1 text-lg font-semibold">{formatPrice(item.price)}</div>
            <div className={`text-sm ${signedClass(item.changePercent)}`}>
              {formatPercent(item.changePercent)}
            </div>
          </div>
        ))}
      </div>

      <SectorHeatmap data={data.heatmap} />
      <div className="mt-6">
        <MarketTables
          topQuant={data.topQuant}
          watchlist={data.watchlist}
          gainers={data.gainers}
          losers={data.losers}
          actives={data.actives}
          topValue={data.topValue}
          topDividend={data.topDividend}
        />
      </div>
    </div>
  );
}
