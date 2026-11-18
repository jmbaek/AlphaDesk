"use client";

import { useMemo } from "react";
import { PriceChart } from "@/components/PriceChart";
import { SortTh, useTableSort } from "@/components/SortTh";
import {
  buildFinvizColumns,
  capBucket,
  formatExchange,
  ratingActionLabel,
  ratingActionTone,
} from "@/lib/finviz";
import { formatCompact, formatDate, formatPercent, formatPrice, signedClass } from "@/lib/format";
import type {
  ChartPoint,
  CompanyOfficerRow,
  EarningsPrint,
  FinancialRow,
  InsiderTradeRow,
  RankedStock,
} from "@/lib/types";

interface FinvizOverviewProps {
  stock: RankedStock;
  chart: ChartPoint[];
  financials: FinancialRow[];
  earningsHistory: EarningsPrint[];
  earningsTrend: Array<{
    period: string;
    growth: number | null;
    epsAvg: number | null;
    revenueAvg: number | null;
    revenueGrowth?: number | null;
    numberOfAnalysts: number | null;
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
}

export function FinvizOverview({
  stock,
  chart,
  financials,
  earningsHistory,
  earningsTrend,
  upgrades,
  officers,
  insiders,
}: FinvizOverviewProps) {
  const columns = useMemo(
    () =>
      buildFinvizColumns({
        stock,
        chart,
        financials,
        earningsTrend,
        earningsHistory,
      }),
    [stock, chart, financials, earningsTrend, earningsHistory],
  );

  const ratingRows = useMemo(
    () =>
      upgrades.map((row) => ({
        ...row,
        actionLabel: ratingActionLabel(row.action),
        changeLabel: row.from && row.to ? `${row.from} → ${row.to}` : (row.to ?? ""),
      })),
    [upgrades],
  );
  const ratingSort = useTableSort(ratingRows);
  const insiderSort = useTableSort(insiders);

  const finvizUrl = `https://finviz.com/quote.ashx?t=${encodeURIComponent(stock.symbol)}`;

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-[0.08em] muted">Last close</div>
          <div className="mt-1 flex flex-wrap items-end gap-3">
            <div className="text-3xl font-semibold tabular-nums">{formatPrice(stock.price)}</div>
            <div className={`text-lg ${signedClass(stock.changePercent)}`}>
              {formatPrice(stock.change)} ({formatPercent(stock.changePercent)})
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs muted">
            <span>{stock.sector}</span>
            <span>{stock.industry}</span>
            <span>{stock.country ?? "—"}</span>
            <span>{capBucket(stock.marketCap)}</span>
            <span>{formatExchange(stock.exchange)}</span>
          </div>
        </div>
        <a
          href={finvizUrl}
          target="_blank"
          rel="noreferrer"
          className="btn-ghost text-xs"
        >
          Open on FinViz
        </a>
      </div>

      <div className="finviz-grid">
        {columns.map((column, columnIndex) => (
          <div key={columnIndex} className="min-w-0">
            {column.map((item, itemIndex) => (
              <div
                key={`${columnIndex}-${itemIndex}-${item.label}`}
                className={`finviz-cell${item.tone === "up" ? " is-up" : item.tone === "down" ? " is-down" : ""}`}
              >
                <span className="finviz-label">{item.label}</span>
                <span className="finviz-value">{item.value}</span>
              </div>
            ))}
          </div>
        ))}
      </div>

      <PriceChart symbol={stock.symbol} points={chart} showMovingAverages height={320} />

      <section className="panel overflow-x-auto p-4">
        <h2 className="serif mb-3 text-xl">Analyst ratings</h2>
        <table className="table-grid finviz-table">
          <thead>
            <tr>
              <SortTh label="Date" column="date" sortKey={ratingSort.sortKey} sortDir={ratingSort.sortDir} onSort={ratingSort.toggle} />
              <SortTh label="Action" column="actionLabel" sortKey={ratingSort.sortKey} sortDir={ratingSort.sortDir} onSort={ratingSort.toggle} />
              <SortTh label="Analyst" column="firm" sortKey={ratingSort.sortKey} sortDir={ratingSort.sortDir} onSort={ratingSort.toggle} />
              <SortTh label="Rating change" column="changeLabel" sortKey={ratingSort.sortKey} sortDir={ratingSort.sortDir} onSort={ratingSort.toggle} />
            </tr>
          </thead>
          <tbody>
            {ratingSort.rows.map((row, index) => (
              <tr key={`${row.firm}-${row.date ?? index}`}>
                <td>{formatDate(row.date)}</td>
                <td className={ratingActionTone(row.action) === "up" ? "chg-up" : ratingActionTone(row.action) === "down" ? "chg-down" : ""}>
                  {row.actionLabel}
                </td>
                <td>{row.firm}</td>
                <td>
                  {row.changeLabel || "—"}
                </td>
              </tr>
            ))}
            {!ratingSort.rows.length && (
              <tr>
                <td colSpan={4} className="muted">
                  No recent rating actions for {stock.symbol}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="panel p-4">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
          <div>
            <h2 className="serif mb-2 text-xl">Company description</h2>
            <p className="text-sm leading-6">
              {stock.summary ?? "No company description available."}
            </p>
            {stock.website && (
              <a
                href={stock.website}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-xs muted underline"
              >
                {stock.website.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>
          <div>
            <h2 className="serif mb-2 text-xl">Officers</h2>
            <div className="space-y-2 text-sm">
              {officers.map((officer) => (
                <div key={`${officer.name}-${officer.title}`}>
                  <div className="font-medium">{officer.name}</div>
                  <div className="text-xs muted">{officer.title}</div>
                </div>
              ))}
              {!officers.length && <div className="muted">No officer list returned.</div>}
            </div>
          </div>
        </div>
      </section>

      <section className="panel overflow-x-auto p-4">
        <h2 className="serif mb-3 text-xl">Insider trading</h2>
        <table className="table-grid finviz-table">
          <thead>
            <tr>
              <SortTh label="Insider" column="name" sortKey={insiderSort.sortKey} sortDir={insiderSort.sortDir} onSort={insiderSort.toggle} />
              <SortTh label="Relationship" column="relation" sortKey={insiderSort.sortKey} sortDir={insiderSort.sortDir} onSort={insiderSort.toggle} />
              <SortTh label="Date" column="date" sortKey={insiderSort.sortKey} sortDir={insiderSort.sortDir} onSort={insiderSort.toggle} />
              <SortTh label="Transaction" column="text" sortKey={insiderSort.sortKey} sortDir={insiderSort.sortDir} onSort={insiderSort.toggle} />
              <SortTh label="Shares" column="shares" sortKey={insiderSort.sortKey} sortDir={insiderSort.sortDir} onSort={insiderSort.toggle} />
              <SortTh label="Value" column="value" sortKey={insiderSort.sortKey} sortDir={insiderSort.sortDir} onSort={insiderSort.toggle} />
            </tr>
          </thead>
          <tbody>
            {insiderSort.rows.map((row, index) => (
              <tr key={`${row.name}-${row.date ?? index}`}>
                <td>{row.name}</td>
                <td>{row.relation || "—"}</td>
                <td>{formatDate(row.date)}</td>
                <td>{row.text || "—"}</td>
                <td>{formatCompact(row.shares)}</td>
                <td>{row.value != null ? formatPrice(row.value) : "—"}</td>
              </tr>
            ))}
            {!insiderSort.rows.length && (
              <tr>
                <td colSpan={6} className="muted">
                  No insider transactions returned for {stock.symbol}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
