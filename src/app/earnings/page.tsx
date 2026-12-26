"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RatingBadge } from "@/components/RatingBadge";
import { Sparkline } from "@/components/Sparkline";
import { SortTh, useTableSort } from "@/components/SortTh";
import { fetchJson } from "@/lib/fetch-json";
import { formatDate, formatPercent, formatPrice, formatRatio, signedClass } from "@/lib/format";
import type { QuantRating } from "@/lib/types";

interface EarningsRow {
  symbol: string;
  name: string;
  date: string;
  dateYmd?: string;
  call?: "AMC" | "BMO" | null;
  daysUntil: number;
  price: number | null;
  changePercent: number | null;
  sparkline?: number[];
  sparklineChange?: number | null;
  quant: { rating: QuantRating; score: number } | null;
  wallStreet: QuantRating | null;
  pe: number | null;
  dividendYield: number | null;
  isWatchlist?: boolean;
  isPortfolio?: boolean;
}

interface Counts {
  thisWeek: number;
  myStocks: number;
}

interface NextUpcomingInfo {
  symbol: string;
  name: string;
  date: string;
  dateYmd: string;
  daysUntil: number;
}

interface EarningsPayload {
  earnings: EarningsRow[];
  allEarnings?: EarningsRow[];
  today: string;
  updatedAt: string | null;
  nextUpcoming?: NextUpcomingInfo | null;
  counts: Counts;
}

type TabKey = "this-week" | "my-stocks";

const TABS: Array<{ id: TabKey; label: string; countKey: keyof Counts }> = [
  {
    id: "this-week",
    label: "This Week",
    countKey: "thisWeek",
  },
  {
    id: "my-stocks",
    label: "Watchlist & Portfolio",
    countKey: "myStocks",
  },
];

export default function EarningsPage() {
  const [allRows, setAllRows] = useState<EarningsRow[]>([]);
  const [fallbackRows, setFallbackRows] = useState<EarningsRow[]>([]);
  const [enrichment, setEnrichment] = useState<
    Record<
      string,
      {
        sparkline: number[];
        sparklineChange: number | null;
        price?: number | null;
        changePercent?: number | null;
      }
    >
  >({});
  const requestedSparksRef = useRef<Set<string>>(new Set());

  const [counts, setCounts] = useState<Counts>({
    thisWeek: 0,
    myStocks: 0,
  });
  const [nextUpcoming, setNextUpcoming] = useState<NextUpcomingInfo | null>(null);
  const [today, setToday] = useState<string>("");
  const [currentTab, setCurrentTab] = useState<TabKey>("this-week");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasAutoSelectedRef = useRef(false);

  const loadData = useCallback(async (tab: TabKey, forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ tab });
      if (forceRefresh) {
        params.set("refresh", "1");
        requestedSparksRef.current.clear();
      }
      const payload = await fetchJson<EarningsPayload>(`/api/earnings?${params.toString()}`);
      if (payload.allEarnings?.length) {
        setAllRows(payload.allEarnings);
      }
      setFallbackRows(payload.earnings ?? []);
      if (payload.counts) {
        setCounts(payload.counts);
        if (
          !hasAutoSelectedRef.current &&
          payload.counts.thisWeek === 0 &&
          payload.counts.myStocks > 0
        ) {
          setCurrentTab("my-stocks");
        }
        hasAutoSelectedRef.current = true;
      }
      setNextUpcoming(payload.nextUpcoming ?? null);
      if (payload.today) setToday(payload.today);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load earnings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData("this-week", false);
  }, [loadData]);

  const filteredRows = useMemo(() => {
    const source = allRows.length > 0 ? allRows : fallbackRows;
    const q = search.trim().toLowerCase();

    const matches = source.filter((item) => {
      if (item.daysUntil < 0) return false;

      if (q) {
        const hay = `${item.symbol} ${item.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (currentTab === "my-stocks") {
        return Boolean(item.isWatchlist || item.isPortfolio) && item.daysUntil >= 0;
      }

      return item.daysUntil >= 0 && item.daysUntil <= 7;
    });

    return matches.map((row) => {
      const extra = enrichment[row.symbol];
      if (!extra) return row;
      return {
        ...row,
        sparkline: extra.sparkline?.length ? extra.sparkline : row.sparkline,
        sparklineChange: extra.sparklineChange ?? row.sparklineChange,
        price: extra.price ?? row.price,
        changePercent: extra.changePercent ?? row.changePercent,
      };
    });
  }, [allRows, fallbackRows, search, currentTab, enrichment]);

  const sort = useTableSort(filteredRows, "date", "asc");

  useEffect(() => {
    const visibleTop = sort.rows.slice(0, 25);
    const missing = visibleTop
      .filter(
        (r) =>
          (!r.sparkline || r.sparkline.length < 2) &&
          !requestedSparksRef.current.has(r.symbol),
      )
      .map((r) => r.symbol);

    if (!missing.length) return;

    missing.forEach((sym) => requestedSparksRef.current.add(sym));
    let cancelled = false;

    void fetchJson<{
      sparklines: Record<
        string,
        {
          sparkline: number[];
          sparklineChange: number | null;
          price?: number | null;
          changePercent?: number | null;
        }
      >;
    }>(`/api/earnings?sparklines=${encodeURIComponent(missing.join(","))}`)
      .then((res) => {
        if (cancelled || !res.sparklines) return;
        setEnrichment((prev) => ({ ...prev, ...res.sparklines }));
      })
      .catch(() => {
        // Ignore background sparkline errors
      });

    return () => {
      cancelled = true;
    };
  }, [sort.rows]);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="serif text-3xl">Earnings</h1>
          <p className="mt-1 text-sm muted">
            Upcoming reports for your watchlist, portfolio, and the ranked universe.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {today && (
            <div className="text-xs muted rounded border border-[var(--line)] bg-[var(--card)] px-2.5 py-1">
              Current Date:{" "}
              <span className="font-semibold text-[var(--ink)]">{formatDate(today)}</span>
            </div>
          )}
          <button
            type="button"
            className="btn-ghost text-xs"
            onClick={() => loadData(currentTab, true)}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      <div className="mt-5 mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const count = counts[tab.countKey];
            const active = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={active ? "btn text-xs font-semibold" : "btn-ghost text-xs"}
                onClick={() => setCurrentTab(tab.id)}
              >
                {tab.label}
                <span
                  className={`ml-1.5 rounded-full px-1.5 py-0.2 text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-black/5 text-[var(--muted)]"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <div className="w-full sm:w-64">
          <input
            type="text"
            className="input text-xs"
            placeholder="Search symbol or name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {error && <div className="mb-4 text-sm text-[var(--down)]">{error}</div>}

      <div className="panel overflow-x-auto">
        <table className="table-grid earnings-table">
          <thead>
            <tr>
              <SortTh label="Date" column="date" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="CALL" column="call" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Trend" column="sparklineChange" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="WS" column="wallStreet" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="P/E" column="pe" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Yield" column="dividendYield" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
            </tr>
          </thead>
          <tbody>
            {sort.rows.map((row) => (
              <tr key={`${row.symbol}-${row.date}`}>
                <td>
                  <div className="font-medium">{formatDate(row.dateYmd || row.date)}</div>
                  {row.daysUntil != null && (
                    <div className="mt-0.5">
                      {row.daysUntil === 0 ? (
                        <span className="inline-block rounded bg-[#1b7a4e]/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#1b7a4e]">
                          TODAY
                        </span>
                      ) : row.daysUntil === 1 ? (
                        <span className="text-[11px] text-[var(--accent)] font-medium">Tomorrow</span>
                      ) : (
                        <span className="text-[11px] muted">In {row.daysUntil}d</span>
                      )}
                    </div>
                  )}
                </td>
                <td>
                  {row.call ? (
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase border ${
                        row.call === "BMO"
                          ? "bg-[#b45309]/10 text-[#b45309] border-[#b45309]/20"
                          : "bg-[#4f46e5]/10 text-[#4f46e5] border-[#4f46e5]/20"
                      }`}
                      title={row.call === "BMO" ? "Before Market Open (BMO)" : "After Market Close (AMC)"}
                    >
                      {row.call}
                    </span>
                  ) : (
                    <span className="text-xs muted">—</span>
                  )}
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    <Link href={`/stock/${row.symbol}`} className="ticker">
                      {row.symbol}
                    </Link>
                    {row.isPortfolio && (
                      <span
                        className="rounded bg-[var(--accent)]/15 px-1 py-0.2 text-[9px] font-semibold tracking-wider text-[var(--accent)] uppercase"
                        title="In your Portfolio"
                      >
                        PORT
                      </span>
                    )}
                    {row.isWatchlist && (
                      <span
                        className="rounded bg-[#173049]/15 px-1 py-0.2 text-[9px] font-semibold tracking-wider text-[#173049] uppercase"
                        title="In your Watchlist"
                      >
                        WATCH
                      </span>
                    )}
                  </div>
                  <div className="text-xs muted" title={row.name}>
                    {row.name}
                  </div>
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
              </tr>
            ))}
            {!sort.rows.length && !error && !loading && (
              <tr>
                <td colSpan={9} className="py-8 text-center text-sm muted">
                  {currentTab === "this-week" && !search.trim() ? (
                    <div className="space-y-2">
                      <div>
                        No companies in the ranked universe are scheduled to report earnings in the
                        next 7 days.
                      </div>
                      {nextUpcoming && (
                        <div className="text-xs">
                          Next scheduled universe report:{" "}
                          <Link
                            href={`/stock/${nextUpcoming.symbol}`}
                            className="ticker text-[var(--navy)] underline"
                          >
                            {nextUpcoming.symbol}
                          </Link>{" "}
                          ({nextUpcoming.name}) on{" "}
                          <strong className="text-[var(--ink)]">
                            {formatDate(nextUpcoming.dateYmd)}
                          </strong>{" "}
                          (in {nextUpcoming.daysUntil}d).
                        </div>
                      )}
                      {counts.myStocks > 0 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            className="btn-ghost text-xs"
                            onClick={() => setCurrentTab("my-stocks")}
                          >
                            View Watchlist &amp; Portfolio ({counts.myStocks})
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    "No earnings reports found for this filter."
                  )}
                </td>
              </tr>
            )}
            {loading && !sort.rows.length && (
              <tr>
                <td colSpan={9} className="py-8 text-center text-sm muted">
                  Loading earnings data…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
