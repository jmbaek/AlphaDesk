"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RatingBadge } from "@/components/RatingBadge";
import { SortTh, useTableSort } from "@/components/SortTh";
import {
  formatDateTime,
  formatMarketCap,
  formatPercent,
  formatPrice,
  signedClass,
} from "@/lib/format";
import type { QuantResult, QuantRating } from "@/lib/types";
import { apiPost, fetchJson } from "@/lib/fetch-json";

interface HoldingRow {
  id: string;
  symbol: string;
  name: string;
  shares: number;
  costBasis: number;
  price: number | null;
  marketValue: number | null;
  pnl: number | null;
  pnlPct: number | null;
  weight: number;
  sector: string;
  quant: QuantResult | null;
}

interface PortfolioPayload {
  portfolio: { holdings: HoldingRow[] };
  totals: { marketValue: number; cost: number; pnl: number; pnlPct: number | null };
  health: { score: number | null; rating: QuantRating | null; coverage: number; count: number };
  sectors: Record<string, number>;
  updatedAt?: string;
}

export default function PortfolioPage() {
  const [data, setData] = useState<PortfolioPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [symbol, setSymbol] = useState("");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");

  async function reload(force = false) {
    if (force) setRefreshing(true);
    try {
      const payload = await fetchJson<PortfolioPayload>(
        force ? "/api/portfolio?refresh=1" : "/api/portfolio",
      );
      setData(payload);
    } finally {
      if (force) setRefreshing(false);
    }
  }

  useEffect(() => {
    reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Failed to load portfolio");
    });
  }, []);

  const sort = useTableSort(data?.portfolio.holdings ?? []);

  async function add() {
    setError(null);
    try {
      await apiPost("/api/portfolio", {
        action: "add",
        symbol,
        shares,
        costBasis: cost,
      });
      setSymbol("");
      setShares("");
      setCost("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add holding");
    }
  }

  async function remove(id: string) {
    try {
      await apiPost("/api/portfolio", { action: "delete", id });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove holding");
    }
  }

  if (!data) {
    return <div className="mx-auto max-w-[1320px] px-6 py-10 muted">{error || "Loading portfolio…"}</div>;
  }

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl">Portfolio</h1>
          <p className="mt-1 text-sm muted">
            Manual holdings with live prices and a Quant health score.
            {data.updatedAt ? ` Quotes as of ${formatDateTime(data.updatedAt)}.` : ""}
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost text-xs"
          onClick={() => void reload(true).catch((err: unknown) => setError(err instanceof Error ? err.message : "Refresh failed"))}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && <div className="mb-4 text-sm text-[var(--down)]">{error}</div>}

      <div className="mb-6 grid gap-3 md:grid-cols-4">
        <div className="panel p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] muted">Market value</div>
          <div className="mt-1 text-2xl">{formatMarketCap(data.totals.marketValue)}</div>
        </div>
        <div className="panel p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] muted">P&L</div>
          <div className={`mt-1 text-2xl ${signedClass(data.totals.pnl)}`}>
            {formatPrice(data.totals.pnl)} ({formatPercent(data.totals.pnlPct)})
          </div>
        </div>
        <div className="panel p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] muted">Health score</div>
          <div className="mt-2 flex items-center gap-2">
            <RatingBadge rating={data.health.rating} />
            <span>{data.health.score ?? "—"}</span>
          </div>
          <div className="mt-1 text-xs muted">
            {data.health.coverage}/{data.health.count} names scored
          </div>
        </div>
        <div className="panel p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] muted">Sector mix</div>
          <div className="mt-2 space-y-1 text-xs">
            {Object.entries(data.sectors)
              .sort((a, b) => b[1] - a[1])
              .map(([sector, weight]) => (
                <div key={sector} className="flex justify-between">
                  <span>{sector}</span>
                  <span>{formatPercent(weight)}</span>
                </div>
              ))}
            {!Object.keys(data.sectors).length && <div className="muted">Add a holding to see mix.</div>}
          </div>
        </div>
      </div>

      <div className="mb-5 grid max-w-3xl gap-2 md:grid-cols-4">
        <input className="input" placeholder="Ticker" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
        <input className="input" placeholder="Shares" value={shares} onChange={(e) => setShares(e.target.value)} />
        <input className="input" placeholder="Cost / share" value={cost} onChange={(e) => setCost(e.target.value)} />
        <button type="button" className="btn" onClick={add}>
          Add holding
        </button>
      </div>

      <div className="panel overflow-x-auto">
        <table className="table-grid">
          <thead>
            <tr>
              <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Shares" column="shares" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Value" column="marketValue" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="P&L" column="pnl" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Weight" column="weight" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sort.rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/stock/${row.symbol}`} className="ticker">
                    {row.symbol}
                  </Link>
                  <div className="text-xs muted">{row.name}</div>
                </td>
                <td>
                  <RatingBadge rating={row.quant?.rating} />
                </td>
                <td>{row.shares}</td>
                <td>{formatPrice(row.price)}</td>
                <td>{formatPrice(row.marketValue)}</td>
                <td className={signedClass(row.pnl)}>
                  {formatPrice(row.pnl)}
                  <div className="text-xs">{formatPercent(row.pnlPct)}</div>
                </td>
                <td>{formatPercent(row.weight)}</td>
                <td>
                  <button type="button" className="btn-ghost" onClick={() => remove(row.id)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {!data.portfolio.holdings.length && (
              <tr>
                <td colSpan={8} className="muted">
                  No holdings yet. Add ticker, shares, and cost basis.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
