"use client";

import Link from "next/link";
import { Sparkline } from "@/components/Sparkline";
import { GradeBadge, RatingBadge } from "@/components/RatingBadge";
import { SortTh, useTableSort } from "@/components/SortTh";
import { formatMarketCap, formatPercent, formatPrice, signedClass } from "@/lib/format";
import type { MarketMover } from "@/lib/market";
import type { RankedStock } from "@/lib/types";

function MoverList({ title, rows }: { title: string; rows: MarketMover[] }) {
  const sort = useTableSort(rows);
  return (
    <section className="panel">
      <div className="border-b border-[var(--line)] px-4 py-3 serif text-lg">{title}</div>
      <table className="table-grid">
        <thead>
          <tr>
            <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
            <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} align="right" />
            <SortTh label="Change %" column="changePercent" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} align="right" />
          </tr>
        </thead>
        <tbody>
          {sort.rows.map((row) => (
            <tr key={row.symbol}>
              <td>
                <Link href={`/stock/${row.symbol}`} className="ticker">
                  {row.symbol}
                </Link>
                <div className="text-xs muted truncate max-w-[180px]">{row.name}</div>
              </td>
              <td className="text-right">{formatPrice(row.price)}</td>
              <td className={`text-right ${signedClass(row.changePercent)}`}>
                {formatPercent(row.changePercent)}
              </td>
            </tr>
          ))}
          {!sort.rows.length && (
            <tr>
              <td className="muted" colSpan={3}>
                No data yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

function QuantTable({ rows }: { rows: RankedStock[] }) {
  const sort = useTableSort(rows);
  return (
    <table className="table-grid">
      <thead>
        <tr>
          <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Value" column="quant.factors.value.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Growth" column="quant.factors.growth.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Mkt cap" column="marketCap" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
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
            <td>
              <RatingBadge rating={row.quant.rating} />
            </td>
            <td>
              <GradeBadge grade={row.quant.factors.value.grade} />
            </td>
            <td>
              <GradeBadge grade={row.quant.factors.growth.grade} />
            </td>
            <td>
              {formatPrice(row.price)}
              <div className={`text-xs ${signedClass(row.changePercent)}`}>
                {formatPercent(row.changePercent)}
              </div>
            </td>
            <td>{formatMarketCap(row.marketCap)}</td>
          </tr>
        ))}
        {!sort.rows.length && (
          <tr>
            <td colSpan={6} className="muted">
              Rankings appear after the first universe pass. Visit Top Rated to start it.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function WatchTable({ rows }: { rows: MarketMover[] }) {
  const sort = useTableSort(rows);
  return (
    <table className="table-grid">
      <thead>
        <tr>
          <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Trend" column="sparklineChange" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} align="right" />
          <SortTh label="Change %" column="changePercent" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} align="right" />
        </tr>
      </thead>
      <tbody>
        {sort.rows.map((row) => (
          <tr key={row.symbol}>
            <td>
              <Link href={`/stock/${row.symbol}`} className="ticker">
                {row.symbol}
              </Link>
            </td>
            <td className="spark-cell">
              <Sparkline values={row.sparkline} />
            </td>
            <td className="text-right">{formatPrice(row.price)}</td>
            <td className={`text-right ${signedClass(row.changePercent)}`}>
              {formatPercent(row.changePercent)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ValueTable({ rows }: { rows: RankedStock[] }) {
  const sort = useTableSort(rows);
  return (
    <table className="table-grid">
      <thead>
        <tr>
          <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Value" column="quant.factors.value.grade" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
        </tr>
      </thead>
      <tbody>
        {sort.rows.map((row) => (
          <tr key={row.symbol}>
            <td className="ticker">
              <Link href={`/stock/${row.symbol}`}>{row.symbol}</Link>
            </td>
            <td>
              <GradeBadge grade={row.quant.factors.value.grade} />
            </td>
            <td>{formatPrice(row.price)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DividendTable({ rows }: { rows: RankedStock[] }) {
  const sort = useTableSort(rows);
  return (
    <table className="table-grid">
      <thead>
        <tr>
          <SortTh label="Symbol" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Quant" column="quant.rating" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
          <SortTh label="Yield" column="dividendYield" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
        </tr>
      </thead>
      <tbody>
        {sort.rows.map((row) => (
          <tr key={row.symbol}>
            <td className="ticker">
              <Link href={`/stock/${row.symbol}`}>{row.symbol}</Link>
            </td>
            <td>
              <RatingBadge rating={row.quant.rating} />
            </td>
            <td>{formatPercent(row.dividendYield)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MarketTables({
  topQuant,
  watchlist,
  gainers,
  losers,
  actives,
  topValue,
  topDividend,
}: {
  topQuant: RankedStock[];
  watchlist: MarketMover[];
  gainers: MarketMover[];
  losers: MarketMover[];
  actives: MarketMover[];
  topValue: RankedStock[];
  topDividend: RankedStock[];
}) {
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
            <h2 className="serif text-xl">Top Quant</h2>
            <Link href="/top" className="text-sm text-[var(--accent)]">
              View all
            </Link>
          </div>
          <QuantTable rows={topQuant} />
        </section>
        <section className="panel">
          <div className="border-b border-[var(--line)] px-4 py-3 serif text-lg">Watchlist</div>
          <WatchTable rows={watchlist} />
        </section>
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <MoverList title="Gainers" rows={gainers} />
        <MoverList title="Losers" rows={losers} />
        <MoverList title="Most active" rows={actives} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section className="panel">
          <div className="border-b border-[var(--line)] px-4 py-3 serif text-lg">Value leaders</div>
          <ValueTable rows={topValue} />
        </section>
        <section className="panel">
          <div className="border-b border-[var(--line)] px-4 py-3 serif text-lg">Dividend quality</div>
          <DividendTable rows={topDividend} />
        </section>
      </div>
    </>
  );
}
