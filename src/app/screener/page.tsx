"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { GradeBadge, RatingBadge } from "@/components/RatingBadge";
import { SortTh, useTableSort } from "@/components/SortTh";
import {
  formatDateTime,
  formatMarketCap,
  formatPercent,
  formatPrice,
  formatRatio,
  signedClass,
} from "@/lib/format";
import { SECTORS } from "@/lib/universe";
import type { LetterGrade, QuantRating, RankedStock, SavedScreen } from "@/lib/types";
import { apiPost, fetchJson } from "@/lib/fetch-json";

const GRADES: LetterGrade[] = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C"];
const RATINGS: QuantRating[] = ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell"];

export default function ScreenerPage() {
  const [stocks, setStocks] = useState<RankedStock[]>([]);
  const [screens, setScreens] = useState<SavedScreen[]>([]);
  const [warming, setWarming] = useState(false);
  const [scored, setScored] = useState(0);
  const [target, setTarget] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [quotesUpdatedAt, setQuotesUpdatedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [snapshotFile, setSnapshotFile] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sectors, setSectors] = useState<string[]>([]);
  const [ratings, setRatings] = useState<QuantRating[]>([]);
  const [minDiv, setMinDiv] = useState("");
  const [maxPe, setMaxPe] = useState("");
  const [minValue, setMinValue] = useState<LetterGrade | "">("");
  const [screenName, setScreenName] = useState("");

  const params = useMemo(() => {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    if (sectors.length) search.set("sectors", sectors.join(","));
    if (ratings.length) search.set("ratings", ratings.join(","));
    if (minDiv) search.set("minDividendYield", String(Number(minDiv) / 100));
    if (maxPe) search.set("maxPe", maxPe);
    if (minValue) search.set("value", minValue);
    return search;
  }, [query, sectors, ratings, minDiv, maxPe, minValue]);

  async function load(options: { wait?: boolean; refresh?: boolean } = {}) {
    setError(null);
    if (options.refresh) setRefreshing(true);
    try {
      const search = new URLSearchParams(params);
      if (options.wait) search.set("wait", "1");
      if (options.refresh) search.set("refresh", "1");
      const payload = await fetchJson<{
        stocks: RankedStock[];
        screens?: SavedScreen[];
        warming: boolean;
        universe?: number;
        target?: number;
        updatedAt?: string | null;
        quotesUpdatedAt?: string | null;
        snapshotFile?: string | null;
      }>(`/api/screener?${search.toString()}`, undefined, options.wait ? 180000 : 45000);
      setStocks(payload.stocks);
      setScreens(payload.screens ?? []);
      setWarming(Boolean(payload.warming));
      setScored(payload.universe ?? payload.stocks.length);
      setTarget(payload.target ?? 0);
      setUpdatedAt(payload.updatedAt ?? null);
      setQuotesUpdatedAt(payload.quotesUpdatedAt ?? null);
      setSnapshotFile(payload.snapshotFile ?? null);
      return payload;
    } finally {
      if (options.refresh) setRefreshing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    async function tick() {
      try {
        const payload = await load({ wait: false, refresh: false });
        if (cancelled) return;
        if (payload.warming) {
          timer = window.setTimeout(tick, 4000);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Screener failed");
      }
    }

    setWarming(true);
    void tick();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.toString()]);

  async function save() {
    setError(null);
    try {
      const payload = await apiPost<{ screen?: SavedScreen }>("/api/screener", {
        action: "save",
        name: screenName || "My screen",
        filters: {
          query,
          sectors,
          ratings,
          minDividendYield: minDiv ? Number(minDiv) / 100 : null,
          maxPe: maxPe ? Number(maxPe) : null,
          minGrade: minValue ? { value: minValue } : {},
        },
      });
      if (!payload.screen) {
        setError("Could not save screen");
        return;
      }
      setScreens((current) => [...current, payload.screen!]);
      setScreenName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save screen");
    }
  }

  const sort = useTableSort(stocks);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl">Screener</h1>
          <p className="mt-1 text-sm muted">
            Filter the universe by Quant rating, factor grades, yield, and valuation.
            {quotesUpdatedAt ? ` Live quotes as of ${formatDateTime(quotesUpdatedAt)}.` : ""}
            {updatedAt ? ` Ranks as of ${formatDateTime(updatedAt)}.` : ""}
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost text-xs"
          onClick={() => void load({ refresh: true }).catch((err: unknown) => setError(err instanceof Error ? err.message : "Refresh failed"))}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing…" : "Refresh Quotes"}
        </button>
      </div>
      {error && <div className="mb-4 text-sm text-[var(--down)]">{error}</div>}
      {warming && (
        <div className="mb-4 text-sm text-[var(--hold)]">
          No daily snapshot yet. Scoring the universe
          {target > 0 ? ` (${scored} of ${target})` : ""}.
        </div>
      )}
      {!warming && !stocks.length && (
        <div className="mb-4 text-sm text-[var(--hold)]">
          No ranked snapshot yet. The 7:00 AM daily job writes one to data/universe/.
        </div>
      )}

      <div className="panel mb-5 grid gap-3 p-4 md:grid-cols-4">
        <input
          className="input"
          placeholder="Symbol or name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className="select"
          value={sectors[0] ?? ""}
          onChange={(event) => setSectors(event.target.value ? [event.target.value] : [])}
        >
          <option value="">All sectors</option>
          {SECTORS.map((sector) => (
            <option key={sector} value={sector}>
              {sector}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={ratings[0] ?? ""}
          onChange={(event) =>
            setRatings(event.target.value ? [event.target.value as QuantRating] : [])
          }
        >
          <option value="">All ratings</option>
          {RATINGS.map((rating) => (
            <option key={rating} value={rating}>
              {rating}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={minValue}
          onChange={(event) => setMinValue(event.target.value as LetterGrade | "")}
        >
          <option value="">Value grade at least</option>
          {GRADES.map((grade) => (
            <option key={grade} value={grade}>
              {grade}
            </option>
          ))}
        </select>
        <input
          className="input"
          placeholder="Min dividend yield %"
          value={minDiv}
          onChange={(event) => setMinDiv(event.target.value)}
        />
        <input
          className="input"
          placeholder="Max trailing P/E"
          value={maxPe}
          onChange={(event) => setMaxPe(event.target.value)}
        />
        <input
          className="input"
          placeholder="Save screen as…"
          value={screenName}
          onChange={(event) => setScreenName(event.target.value)}
        />
        <button type="button" className="btn" onClick={save}>
          Save screen
        </button>
      </div>

      {screens.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {screens.map((screen) => (
            <span key={screen.id} className="border border-[var(--line)] px-2 py-1 text-xs">
              {screen.name}
            </span>
          ))}
        </div>
      )}

      <div className="panel overflow-x-auto">
        <table className="table-grid">
          <thead>
            <tr>
              <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="WS" column="wallStreet" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Value" column="quant.factors.value.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Growth" column="quant.factors.growth.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Prof." column="quant.factors.profitability.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Mom." column="quant.factors.momentum.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Rev." column="quant.factors.epsRevisions.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Yield" column="dividendYield" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="P/E" column="pe" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Cap" column="marketCap" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
            </tr>
          </thead>
          <tbody>
            {sort.rows.map((row) => (
              <tr key={row.symbol}>
                <td>
                  <Link href={`/stock/${row.symbol}`} className="ticker">
                    {row.symbol}
                  </Link>
                  <div className="text-xs muted">{row.sector}</div>
                </td>
                <td>
                  <RatingBadge rating={row.quant.rating} />
                </td>
                <td>
                  <RatingBadge rating={row.wallStreet} />
                </td>
                <td>
                  <GradeBadge grade={row.quant.factors.value.grade} />
                </td>
                <td>
                  <GradeBadge grade={row.quant.factors.growth.grade} />
                </td>
                <td>
                  <GradeBadge grade={row.quant.factors.profitability.grade} />
                </td>
                <td>
                  <GradeBadge grade={row.quant.factors.momentum.grade} />
                </td>
                <td>
                  <GradeBadge grade={row.quant.factors.epsRevisions.grade} />
                </td>
                <td>{formatPercent(row.dividendYield)}</td>
                <td>{formatRatio(row.pe)}</td>
                <td className={signedClass(row.changePercent)}>{formatPrice(row.price)}</td>
                <td>{formatMarketCap(row.marketCap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 text-xs muted">
        {stocks.length} names{target > 0 ? ` in a ${target}-name universe` : ""}
        {snapshotFile ? ` · ${snapshotFile}` : ""}
      </div>
    </div>
  );
}
