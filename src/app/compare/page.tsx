"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { GradeBadge, RatingBadge } from "@/components/RatingBadge";
import { useTableSort } from "@/components/SortTh";
import {
  formatDateTime,
  formatMarketCap,
  formatPercent,
  formatPrice,
  formatRatio,
} from "@/lib/format";
import type { RankedStock } from "@/lib/types";
import { fetchJson } from "@/lib/fetch-json";

const PRESET = "AAPL,MSFT,GOOGL,AMZN,META,NVDA";

export default function ComparePage() {
  const [input, setInput] = useState(PRESET);
  const [stocks, setStocks] = useState<Array<RankedStock | { symbol: string; error: true }>>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(symbols = input, force = false) {
    setBusy(true);
    setError(null);
    try {
      const url = `/api/compare?symbols=${encodeURIComponent(symbols)}${force ? "&refresh=1" : ""}`;
      const payload = await fetchJson<{
        stocks: Array<RankedStock | { symbol: string; error: true }>;
        updatedAt?: string;
      }>(url, undefined, 60000);
      setStocks(payload.stocks);
      if (payload.updatedAt) setUpdatedAt(payload.updatedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Compare failed");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void run(PRESET);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ok = useMemo(
    () => stocks.filter((row): row is RankedStock => !("error" in row && row.error)),
    [stocks],
  );
  const sort = useTableSort(ok);

  const rows: Array<{ label: string; column: string; render: (stock: RankedStock) => ReactNode }> = [
    { label: "Price", column: "price", render: (s) => formatPrice(s.price) },
    { label: "Quant", column: "quant.rating", render: (s) => <RatingBadge rating={s.quant.rating} /> },
    { label: "Score", column: "quant.score", render: (s) => s.quant.score.toFixed(2) },
    { label: "Wall Street", column: "wallStreet", render: (s) => <RatingBadge rating={s.wallStreet} /> },
    { label: "Value", column: "quant.factors.value.grade", render: (s) => <GradeBadge grade={s.quant.factors.value.grade} /> },
    { label: "Growth", column: "quant.factors.growth.grade", render: (s) => <GradeBadge grade={s.quant.factors.growth.grade} /> },
    { label: "Profitability", column: "quant.factors.profitability.grade", render: (s) => <GradeBadge grade={s.quant.factors.profitability.grade} /> },
    { label: "Momentum", column: "quant.factors.momentum.grade", render: (s) => <GradeBadge grade={s.quant.factors.momentum.grade} /> },
    { label: "EPS revisions", column: "quant.factors.epsRevisions.grade", render: (s) => <GradeBadge grade={s.quant.factors.epsRevisions.grade} /> },
    { label: "Mkt cap", column: "marketCap", render: (s) => formatMarketCap(s.marketCap) },
    { label: "P/E", column: "pe", render: (s) => formatRatio(s.pe) },
    { label: "Fwd P/E", column: "forwardPe", render: (s) => formatRatio(s.forwardPe) },
    { label: "PEG", column: "peg", render: (s) => formatRatio(s.peg) },
    { label: "Yield", column: "dividendYield", render: (s) => formatPercent(s.dividendYield) },
    { label: "ROE", column: "roe", render: (s) => formatPercent(s.roe) },
    { label: "Op. margin", column: "operatingMargin", render: (s) => formatPercent(s.operatingMargin) },
    { label: "Rev growth", column: "revenueGrowth", render: (s) => formatPercent(s.revenueGrowth) },
    { label: "Target upside", column: "upside", render: (s) => formatPercent(s.upside) },
  ];

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <h1 className="serif text-3xl">Compare</h1>
      <p className="mt-1 mb-5 text-sm muted">
        Side-by-side Quant grades and key stats for up to six names.
        {updatedAt ? ` Live quotes as of ${formatDateTime(updatedAt)}.` : ""}
      </p>
      <div className="mb-5 flex max-w-3xl gap-2">
        <input
          className="input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="AAPL,MSFT,GOOGL"
        />
        <button type="button" className="btn" onClick={() => run(input, true)} disabled={busy}>
          {busy ? "Loading…" : "Compare"}
        </button>
      </div>
      {error && <div className="mb-4 text-sm text-[var(--down)]">{error}</div>}
      <div className="panel overflow-x-auto">
        <table className="table-grid">
          <thead>
            <tr>
              <th>Metric</th>
              {sort.rows.map((stock) => (
                <th key={stock.symbol}>
                  <Link href={`/stock/${stock.symbol}`} className="ticker">
                    {stock.symbol}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td>
                  <button
                    type="button"
                    className={`sort-th${sort.sortKey === row.column ? " is-active" : ""}`}
                    onClick={() => sort.toggle(row.column)}
                  >
                    <span>{row.label}</span>
                    <span className="sort-ind" aria-hidden="true">
                      {sort.sortKey === row.column ? (sort.sortDir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                </td>
                {sort.rows.map((stock) => (
                  <td key={stock.symbol}>{row.render(stock)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
