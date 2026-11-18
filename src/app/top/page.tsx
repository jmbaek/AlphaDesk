"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { GradeBadge, RatingBadge } from "@/components/RatingBadge";
import { SortTh, useTableSort } from "@/components/SortTh";
import { formatDateTime, formatMarketCap, formatPercent, formatPrice } from "@/lib/format";
import type { RankedStock } from "@/lib/types";
import { fetchJson } from "@/lib/fetch-json";

const LISTS = [
  { id: "quant", label: "Top Quant" },
  { id: "value", label: "Top Value" },
  { id: "growth", label: "Top Growth" },
  { id: "tech", label: "Top Tech" },
  { id: "dividend", label: "Dividend quality" },
  { id: "small", label: "Smaller caps" },
] as const;

function TopTable({ rows }: { rows: RankedStock[] }) {
  const ranked = useMemo(
    () => rows.map((row, index) => ({ ...row, rank: index + 1 })),
    [rows],
  );
  const sort = useTableSort(ranked);
  return (
    <table className="table-grid">
      <thead>
        <tr>
          <SortTh label="#" column="rank" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Value" column="quant.factors.value.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Growth" column="quant.factors.growth.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Yield" column="dividendYield" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Cap" column="marketCap" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
        </tr>
      </thead>
      <tbody>
        {sort.rows.map((row) => (
          <tr key={row.symbol}>
            <td className="muted">{row.rank}</td>
            <td>
              <Link href={`/stock/${row.symbol}`} className="ticker">
                {row.symbol}
              </Link>
              <div className="text-xs muted">{row.name}</div>
            </td>
            <td>
              <RatingBadge rating={row.quant.rating} />
            </td>
            <td>
              <GradeBadge grade={row.quant.factors.value.grade} />
            </td>
            <td>
              <GradeBadge grade={row.quant.factors.growth.grade} />
            </td>
            <td>{formatPercent(row.dividendYield)}</td>
            <td>{formatPrice(row.price)}</td>
            <td>{formatMarketCap(row.marketCap)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function TopPage() {
  const [stocks, setStocks] = useState<RankedStock[]>([]);
  const [list, setList] = useState<(typeof LISTS)[number]["id"]>("quant");
  const [error, setError] = useState<string | null>(null);
  const [warming, setWarming] = useState(false);
  const [scored, setScored] = useState(0);
  const [target, setTarget] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [snapshotFile, setSnapshotFile] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    async function tick() {
      try {
        const payload = await fetchJson<{
          stocks: RankedStock[];
          warming: boolean;
          universe?: number;
          target?: number;
          updatedAt?: string | null;
          snapshotFile?: string | null;
        }>("/api/screener");
        if (cancelled) return;
        setStocks(payload.stocks);
        setWarming(Boolean(payload.warming));
        setScored(payload.universe ?? payload.stocks.length);
        setTarget(payload.target ?? 0);
        setUpdatedAt(payload.updatedAt ?? null);
        setSnapshotFile(payload.snapshotFile ?? null);
        if (payload.warming) {
          timer = window.setTimeout(tick, 4000);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load rankings");
      }
    }

    setWarming(true);
    void tick();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const rows = (() => {
    if (list === "value") {
      return [...stocks].sort(
        (a, b) => (b.quant.factors.value.score ?? 0) - (a.quant.factors.value.score ?? 0),
      );
    }
    if (list === "growth") {
      return [...stocks].sort(
        (a, b) => (b.quant.factors.growth.score ?? 0) - (a.quant.factors.growth.score ?? 0),
      );
    }
    if (list === "tech") {
      return stocks.filter((item) => item.sector === "Technology");
    }
    if (list === "dividend") {
      return stocks
        .filter((item) => (item.dividendYield ?? 0) > 0.015)
        .sort((a, b) => b.quant.score - a.quant.score);
    }
    if (list === "small") {
      return [...stocks]
        .filter((item) => (item.marketCap ?? 0) > 0 && (item.marketCap ?? 0) < 40e9)
        .sort((a, b) => b.quant.score - a.quant.score);
    }
    return stocks;
  })().slice(0, 25);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <h1 className="serif text-3xl">Top Rated</h1>
      <p className="mt-1 mb-5 text-sm muted">
        Curated slices of the Quant universe — the personal version of Seeking Alpha top lists.
        {updatedAt ? ` Ranks as of ${formatDateTime(updatedAt)}.` : ""}
        {snapshotFile ? ` (${snapshotFile})` : ""}
      </p>
      <div className="mb-4 flex flex-wrap gap-2">
        {LISTS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={list === item.id ? "btn" : "btn-ghost"}
            onClick={() => setList(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {error && <div className="mb-4 text-[var(--down)]">{error}</div>}
      {warming && (
        <div className="mb-4 text-sm muted">
          No daily snapshot yet. Scoring{target > 0 ? ` (${scored} of ${target})` : ""}…
        </div>
      )}
      <div className="panel overflow-x-auto">
        <TopTable key={list} rows={rows} />
      </div>
    </div>
  );
}
