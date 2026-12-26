"use client";

import { useEffect, useState } from "react";
import { MarketTables } from "@/components/MarketTables";
import { SectorHeatmap } from "@/components/SectorHeatmap";
import { fetchJson } from "@/lib/fetch-json";
import { formatDateTime, formatPercent, formatPrice, signedClass } from "@/lib/format";
import type { MarketPayload } from "@/lib/market";

export default function HomePage() {
  const [data, setData] = useState<MarketPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchJson<MarketPayload>("/api/market", undefined, 45000)
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load market data");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return <div className="mx-auto max-w-[1320px] px-6 py-10 text-[var(--down)]">{error}</div>;
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[1320px] px-6 py-10 text-sm muted">
        Loading market desk…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl">Market</h1>
          <p className="mt-1 text-sm muted">
            Research desk with Quant ratings, dividend grades, and your own notes.
            {data.universeUpdatedAt
              ? ` Quant lists as of ${formatDateTime(data.universeUpdatedAt)}.`
              : ""}
          </p>
        </div>
        {!data.universeReady && (
          <div className="text-sm text-[var(--hold)]">
            No daily Quant snapshot yet. The 7:00 AM job writes one to data/universe/.
          </div>
        )}
      </div>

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
