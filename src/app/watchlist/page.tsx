"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RatingBadge } from "@/components/RatingBadge";
import { Sparkline } from "@/components/Sparkline";
import { SortTh, useTableSort } from "@/components/SortTh";
import { formatPercent, formatPrice, formatRatio, signedClass } from "@/lib/format";
import type { QuantResult, QuantRating } from "@/lib/types";
import { fetchJson } from "@/lib/fetch-json";

interface WatchRow {
  symbol: string;
  name: string;
  price: number | null;
  changePercent: number | null;
  sparkline?: number[];
  sparklineChange?: number | null;
  quant: QuantResult | null;
  wallStreet: QuantRating | null;
  pe: number | null;
  dividendYield: number | null;
  sector: string | null;
}

interface WatchList {
  id: string;
  name: string;
  symbols: string[];
  rows: WatchRow[];
}

export default function WatchlistPage() {
  const [lists, setLists] = useState<WatchList[]>([]);
  const [active, setActive] = useState("default");
  const [symbol, setSymbol] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const payload = await fetchJson<{ lists: WatchList[] }>("/api/watchlist");
    setLists(payload.lists);
    if (!payload.lists.find((list: WatchList) => list.id === active)) {
      setActive(payload.lists[0]?.id ?? "default");
    }
  }

  useEffect(() => {
    reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Failed to load watchlists");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = lists.find((list) => list.id === active) ?? lists[0];
  const sort = useTableSort(current?.rows ?? []);

  async function add() {
    setError(null);
    const response = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", symbol, watchlistId: current?.id }),
    });
    let payload: { error?: string } = {};
    try {
      payload = await response.json();
    } catch {
      // ignore
    }
    if (!response.ok) {
      setError(payload.error || `Could not add symbol (${response.status})`);
      return;
    }
    setSymbol("");
    await reload();
  }

  async function remove(ticker: string) {
    await fetch("/api/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove", symbol: ticker, watchlistId: current?.id }),
    });
    await reload();
  }

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <h1 className="serif text-3xl">Watchlist</h1>
      <p className="mt-1 mb-5 text-sm muted">Keep names you want to revisit, with Quant and Wall Street ratings visible.</p>
      {error && <div className="mb-4 text-sm text-[var(--down)]">{error}</div>}
      <div className="mb-4 flex flex-wrap gap-2">
        {lists.map((list) => (
          <button
            key={list.id}
            type="button"
            className={list.id === current?.id ? "btn" : "btn-ghost"}
            onClick={() => setActive(list.id)}
          >
            {list.name}
          </button>
        ))}
      </div>
      <div className="mb-5 flex max-w-md gap-2">
        <input
          className="input"
          placeholder="Add ticker"
          value={symbol}
          onChange={(event) => setSymbol(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && add()}
        />
        <button type="button" className="btn" onClick={add}>
          Add
        </button>
      </div>
      <div className="panel overflow-x-auto">
        <table className="table-grid">
          <thead>
            <tr>
              <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Trend" column="sparklineChange" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="WS" column="wallStreet" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="P/E" column="pe" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Yield" column="dividendYield" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sort.rows.map((row) => (
              <tr key={row.symbol}>
                <td>
                  <Link href={`/stock/${row.symbol}`} className="ticker">
                    {row.symbol}
                  </Link>
                  <div className="text-xs muted">{row.name}</div>
                </td>
                <td className="spark-cell">
                  <Sparkline values={row.sparkline} />
                </td>
                <td>
                  <RatingBadge rating={row.quant?.rating} />
                </td>
                <td>
                  <RatingBadge rating={row.wallStreet} />
                </td>
                <td>{formatRatio(row.pe)}</td>
                <td>{formatPercent(row.dividendYield)}</td>
                <td className={signedClass(row.changePercent)}>{formatPrice(row.price)}</td>
                <td>
                  <button type="button" className="btn-ghost" onClick={() => remove(row.symbol)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
