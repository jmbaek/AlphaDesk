"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { FactorGrades } from "@/components/FactorGrades";
import { FinvizOverview } from "@/components/FinvizOverview";
import { PriceChart } from "@/components/PriceChart";
import { GradeBadge, RatingBadge } from "@/components/RatingBadge";
import { StockNews } from "@/components/StockNews";
import { WatchlistButton } from "@/components/WatchlistButton";
import { fetchJson } from "@/lib/fetch-json";
import {
  formatCompact,
  formatDate,
  formatMarketCap,
  formatPercent,
  formatPrice,
  formatRatio,
  signedClass,
} from "@/lib/format";
import type {
  ChartPoint,
  CompanyOfficerRow,
  EarningsPrint,
  FinancialRow,
  InsiderTradeRow,
  Note,
  PriceAlert,
  RankedStock,
  StockNewsItem,
} from "@/lib/types";

interface StockPayload {
  stock: RankedStock;
  peers: RankedStock[];
  report: string;
  earningsHistory: EarningsPrint[];
  recommendationTrend: Array<{
    period: string;
    strongBuy: number;
    buy: number;
    hold: number;
    sell: number;
    strongSell: number;
  }>;
  upgrades: Array<{
    date: string | null;
    firm: string;
    from: string | null;
    to: string | null;
    action: string | null;
  }>;
  officers: CompanyOfficerRow[];
  insiders: InsiderTradeRow[];
  earningsTrend: Array<{
    period: string;
    growth: number | null;
    epsAvg: number | null;
    epsLow: number | null;
    epsHigh: number | null;
    revenueAvg: number | null;
    revenueGrowth: number | null;
    numberOfAnalysts: number | null;
  }>;
  chart: ChartPoint[];
  financials: FinancialRow[];
  news: StockNewsItem[];
  isWatched: boolean;
  notes: Note[];
  alerts: PriceAlert[];
}

const TABS = [
  "Overview",
  "FinViz",
  "Quant",
  "Estimates",
  "Financials",
  "Dividends",
  "Analysis",
  "Notes",
] as const;

type TabType = (typeof TABS)[number];

export default function StockPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol: rawSymbol } = use(params);
  const symbol = decodeURIComponent(rawSymbol).toUpperCase();

  const [data, setData] = useState<StockPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabType>("Overview");

  // Note creation
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchJson<StockPayload>(`/api/stock/${encodeURIComponent(symbol)}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load stock data");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [symbol]);

  async function handleAddNote() {
    if (!noteTitle.trim() && !noteBody.trim()) return;
    setNoteSaving(true);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          symbol,
          title: noteTitle.trim() || "Note",
          body: noteBody.trim(),
        }),
      });
      const payload = (await res.json()) as { ok?: boolean; note?: Note; error?: string };
      if (!res.ok || !payload.note) {
        throw new Error(payload.error || "Failed to save note");
      }
      setData((prev) =>
        prev ? { ...prev, notes: [payload.note!, ...prev.notes] } : prev,
      );
      setNoteTitle("");
      setNoteBody("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not save note");
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleDeleteNote(id: string) {
    try {
      await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      setData((prev) =>
        prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== id) } : prev,
      );
    } catch {
      alert("Failed to delete note");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1320px] px-6 py-12">
        <div className="text-sm muted">Loading research sheet for {symbol}…</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-[1320px] px-6 py-12">
        <div className="text-sm text-[var(--down)]">{error || "Stock not found"}</div>
        <div className="mt-4">
          <Link href="/" className="btn">
            Back to Market
          </Link>
        </div>
      </div>
    );
  }

  const { stock, chart, financials, news, isWatched, notes } = data;

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      {/* Top Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="serif text-3xl font-bold">{stock.symbol}</h1>
            <span className="text-xl muted font-normal">{stock.name}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs muted">
            <span>{stock.sector}</span>
            <span>·</span>
            <span>{stock.industry}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            <div className="text-2xl font-bold">{formatPrice(stock.price)}</div>
            <div className={`text-sm ${signedClass(stock.changePercent)}`}>
              {formatPrice(stock.change)} ({formatPercent(stock.changePercent)})
            </div>
          </div>
          <div className="flex items-center gap-2">
            <RatingBadge rating={stock.quant.rating} />
            {stock.wallStreet && (
              <span className="text-xs muted">
                WS: <strong>{stock.wallStreet}</strong>
              </span>
            )}
          </div>
          <WatchlistButton symbol={stock.symbol} watched={isWatched} />
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex overflow-x-auto border-b border-[var(--line)] text-sm">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            className={`cursor-pointer px-4 py-2 font-medium transition-colors border-b-2 -mb-[2px] ${
              tab === t
                ? "border-[var(--navy)] text-[var(--foreground)] font-semibold"
                : "border-transparent text-gray-500 hover:text-[var(--foreground)]"
            }`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Tab: Overview */}
      {tab === "Overview" && (
        <div className="space-y-6">
          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Price chart</h2>
            <PriceChart symbol={symbol} points={chart} showMovingAverages height={300} />
          </div>

          <div>
            <h2 className="serif text-lg font-semibold mb-2">Quant factor grades</h2>
            <FactorGrades quant={stock.quant} />
          </div>

          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Key metrics</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6 text-sm">
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] muted">Market cap</div>
                <div className="mt-1 font-semibold">{formatMarketCap(stock.marketCap)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] muted">Trailing P/E</div>
                <div className="mt-1 font-semibold">{formatRatio(stock.pe)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] muted">Forward P/E</div>
                <div className="mt-1 font-semibold">{formatRatio(stock.forwardPe)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] muted">PEG ratio</div>
                <div className="mt-1 font-semibold">{formatRatio(stock.peg)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] muted">EV / EBITDA</div>
                <div className="mt-1 font-semibold">{formatRatio(stock.evEbitda)}</div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] muted">Div yield</div>
                <div className="mt-1 font-semibold">{formatPercent(stock.dividendYield)}</div>
              </div>
            </div>
          </div>

          {data.peers.length > 0 && (
            <div className="panel p-4">
              <h2 className="serif text-lg font-semibold mb-3">Sector peers</h2>
              <div className="overflow-x-auto">
                <table className="table-grid">
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th>Quant</th>
                      <th>Value</th>
                      <th>Growth</th>
                      <th>Price</th>
                      <th>Cap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.peers.map((peer) => (
                      <tr key={peer.symbol}>
                        <td>
                          <Link href={`/stock/${peer.symbol}`} className="ticker">
                            {peer.symbol}
                          </Link>
                          <div className="text-xs muted">{peer.name}</div>
                        </td>
                        <td>
                          <RatingBadge rating={peer.quant.rating} />
                        </td>
                        <td>
                          <GradeBadge grade={peer.quant.factors.value.grade} />
                        </td>
                        <td>
                          <GradeBadge grade={peer.quant.factors.growth.grade} />
                        </td>
                        <td>{formatPrice(peer.price)}</td>
                        <td>{formatMarketCap(peer.marketCap)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <StockNews symbol={stock.symbol} name={stock.name} items={news} />
        </div>
      )}

      {/* Tab: FinViz */}
      {tab === "FinViz" && (
        <FinvizOverview
          stock={stock}
          chart={chart}
          financials={financials}
          earningsHistory={data.earningsHistory}
          earningsTrend={data.earningsTrend}
          upgrades={data.upgrades}
          officers={data.officers}
          insiders={data.insiders}
        />
      )}

      {/* Tab: Quant */}
      {tab === "Quant" && (
        <div className="space-y-6">
          <div className="panel p-4">
            <h2 className="serif text-xl mb-1">
              Quant Score: {stock.quant.score.toFixed(2)} / 5.00 — {stock.quant.rating}
            </h2>
            <p className="text-xs muted mb-4">
              Ranked against {stock.quant.peerCount} {stock.quant.sector} peers.
            </p>
            <FactorGrades quant={stock.quant} />
          </div>

          {Object.entries(stock.quant.factors).map(([key, factor]) => (
            <div key={key} className="panel p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="serif text-lg font-semibold">{factor.label}</h3>
                <GradeBadge grade={factor.grade} />
              </div>
              <table className="table-grid text-sm">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th>Company</th>
                    <th>Sector median</th>
                    <th>Direction</th>
                  </tr>
                </thead>
                <tbody>
                  {factor.metrics.map((m) => (
                    <tr key={m.label}>
                      <td>{m.label}</td>
                      <td className="font-medium">
                        {m.display || (m.value != null ? Number(m.value).toFixed(2) : "—")}
                      </td>
                      <td className="muted">
                        {m.peerMedian != null ? Number(m.peerMedian).toFixed(2) : "—"}
                      </td>
                      <td className="text-xs muted">
                        {m.higherIsBetter ? "Higher is better" : "Lower is better"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Tab: Estimates */}
      {tab === "Estimates" && (
        <div className="space-y-6">
          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Quarterly EPS surprises</h2>
            <table className="table-grid text-sm">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Quarter</th>
                  <th>Estimate</th>
                  <th>Actual</th>
                  <th>Surprise</th>
                </tr>
              </thead>
              <tbody>
                {data.earningsHistory.map((row) => (
                  <tr key={row.period}>
                    <td>{row.period}</td>
                    <td className="muted">{row.quarter || "—"}</td>
                    <td>{row.estimate != null ? formatPrice(row.estimate) : "—"}</td>
                    <td className="font-semibold">{row.actual != null ? formatPrice(row.actual) : "—"}</td>
                    <td className={signedClass(row.surprisePercent)}>
                      {row.surprisePercent != null ? formatPercent(row.surprisePercent) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Forward earnings & revenue trend</h2>
            <table className="table-grid text-sm">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>EPS Avg</th>
                  <th>EPS Low</th>
                  <th>EPS High</th>
                  <th>Revenue Avg</th>
                  <th>Growth</th>
                </tr>
              </thead>
              <tbody>
                {data.earningsTrend.map((row) => (
                  <tr key={row.period}>
                    <td>{row.period}</td>
                    <td>{row.epsAvg != null ? formatPrice(row.epsAvg) : "—"}</td>
                    <td className="muted">{row.epsLow != null ? formatPrice(row.epsLow) : "—"}</td>
                    <td className="muted">{row.epsHigh != null ? formatPrice(row.epsHigh) : "—"}</td>
                    <td>{row.revenueAvg != null ? formatCompact(row.revenueAvg) : "—"}</td>
                    <td className={signedClass(row.growth)}>
                      {row.growth != null ? formatPercent(row.growth) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.upgrades.length > 0 && (
            <div className="panel p-4">
              <h2 className="serif text-lg font-semibold mb-3">Recent analyst actions</h2>
              <table className="table-grid text-sm">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Firm</th>
                    <th>From</th>
                    <th>To</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upgrades.map((u, i) => (
                    <tr key={i}>
                      <td className="muted">{u.date || "—"}</td>
                      <td className="font-medium">{u.firm}</td>
                      <td className="muted">{u.from || "—"}</td>
                      <td className="font-semibold">{u.to || "—"}</td>
                      <td>{u.action || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab: Financials */}
      {tab === "Financials" && (
        <div className="panel p-4">
          <h2 className="serif text-lg font-semibold mb-3">Annual statements</h2>
          {!financials.length ? (
            <div className="text-sm muted">No historical financial statements available.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-grid text-sm">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Revenue</th>
                    <th>Operating Income</th>
                    <th>Net Income</th>
                    <th>Operating Cashflow</th>
                    <th>Free Cashflow</th>
                    <th>Total Assets</th>
                  </tr>
                </thead>
                <tbody>
                  {financials.map((row) => (
                    <tr key={row.date}>
                      <td className="font-medium">{formatDate(row.date)}</td>
                      <td>{formatCompact(row.revenue)}</td>
                      <td>{formatCompact(row.operatingIncome)}</td>
                      <td>{formatCompact(row.netIncome)}</td>
                      <td>{formatCompact(row.operatingCashFlow)}</td>
                      <td>{formatCompact(row.freeCashFlow)}</td>
                      <td>{formatCompact(row.totalAssets)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab: Dividends */}
      {tab === "Dividends" && (
        <div className="space-y-6">
          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Dividend scorecard</h2>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div className="panel p-3">
                <div className="text-xs uppercase tracking-wide muted">Yield grade</div>
                <div className="mt-2">
                  <GradeBadge grade={stock.dividends.yieldGrade} />
                </div>
              </div>
              <div className="panel p-3">
                <div className="text-xs uppercase tracking-wide muted">Safety grade</div>
                <div className="mt-2">
                  <GradeBadge grade={stock.dividends.safetyGrade} />
                </div>
              </div>
              <div className="panel p-3">
                <div className="text-xs uppercase tracking-wide muted">Growth grade</div>
                <div className="mt-2">
                  <GradeBadge grade={stock.dividends.growthGrade} />
                </div>
              </div>
              <div className="panel p-3">
                <div className="text-xs uppercase tracking-wide muted">Consistency</div>
                <div className="mt-2">
                  <GradeBadge grade={stock.dividends.consistencyGrade} />
                </div>
              </div>
            </div>
            <div className="mt-4 flex gap-6 text-sm">
              <div>
                <span className="muted">Dividend yield: </span>
                <span className="font-semibold">{formatPercent(stock.dividends.yield)}</span>
              </div>
              <div>
                <span className="muted">Payout ratio: </span>
                <span className="font-semibold">{formatPercent(stock.dividends.payoutRatio)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Analysis */}
      {tab === "Analysis" && (
        <div className="panel p-6 space-y-4">
          <h2 className="serif text-2xl font-semibold mb-2">Automated Research Memo</h2>
          <div className="space-y-4 text-sm leading-relaxed text-[var(--foreground)]">
            {data.report.split("\n\n").map((para, i) => (
              <p key={i} className="panel p-3 bg-opacity-30">
                {para}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Notes */}
      {tab === "Notes" && (
        <div className="space-y-6">
          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Add private research note</h2>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Title (e.g. Q3 Earnings Thesis)"
                className="input w-full"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
              />
              <textarea
                placeholder="Write your research notes, catalyst tracking, or thesis here…"
                className="input w-full h-28"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={handleAddNote}
                disabled={noteSaving}
              >
                {noteSaving ? "Saving…" : "Save Note"}
              </button>
            </div>
          </div>

          <div className="panel p-4">
            <h2 className="serif text-lg font-semibold mb-3">Saved notes ({notes.length})</h2>
            {!notes.length ? (
              <div className="text-sm muted">No notes saved for {symbol} yet.</div>
            ) : (
              <div className="space-y-3">
                {notes.map((n) => (
                  <div key={n.id} className="border border-[var(--line)] p-3 rounded">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold">{n.title}</div>
                      <button
                        type="button"
                        className="text-xs text-[var(--down)] hover:underline cursor-pointer"
                        onClick={() => handleDeleteNote(n.id)}
                      >
                        Delete
                      </button>
                    </div>
                    <div className="mt-2 text-sm whitespace-pre-wrap">{n.body}</div>
                    <div className="mt-2 text-[10px] muted">
                      Updated {formatDate(n.updatedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
