"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { SortTh, useTableSort } from "@/components/SortTh";
import {
  formatMarketCap,
  formatNumber,
  formatPercent,
  signedClass,
} from "@/lib/format";
import {
  heatColor,
  layoutTreemap,
  type HeatNode,
  type SectorHeatmapData,
} from "@/lib/heatmap";

const LEGEND = [-3, -2, -1, 0, 1, 2, 3];

function formatWeight(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${formatNumber(value * 100, 2)}%`;
}

export function SectorHeatmap({ data }: { data: SectorHeatmapData }) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [sectorId, setSectorId] = useState<string | null>(null);
  const [industryId, setIndustryId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  useEffect(() => {
    const node = boardRef.current;
    if (!node) return undefined;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setSize({
        width: Math.floor(entry.contentRect.width),
        height: Math.floor(entry.contentRect.height),
      });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const sector = data.sectors.find((item) => item.id === sectorId) ?? null;
  const industry = sector?.children.find((item) => item.id === industryId) ?? null;
  const viewNodes: HeatNode[] = industry?.children ?? sector?.children ?? data.sectors;
  const tableSort = useTableSort(data.sectors, "weight", "desc");

  const rects = useMemo(
    () => layoutTreemap(viewNodes, size.width, size.height, 3),
    [viewNodes, size.width, size.height],
  );
  const byId = useMemo(() => new Map(viewNodes.map((node) => [node.id, node])), [viewNodes]);
  const hover = hoverId ? byId.get(hoverId) ?? null : null;

  function openAll() {
    setSectorId(null);
    setIndustryId(null);
  }

  function openSector(id: string) {
    setSectorId(id);
    setIndustryId(null);
  }

  function onCellClick(node: HeatNode) {
    if (node.kind === "sector") {
      openSector(node.id);
      return;
    }
    if (node.kind === "industry") {
      setIndustryId(node.id);
    }
  }

  if (!data.sectors.length) {
    return (
      <section className="panel p-4">
        <h2 className="serif text-xl">Sectors</h2>
        <p className="mt-2 text-sm muted">
          Heatmap appears after the daily universe snapshot is available.
        </p>
      </section>
    );
  }

  return (
      <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
        <div>
          <h2 className="serif text-xl">Sectors</h2>
          <p className="mt-1 text-sm muted">
            {data.sectors.length} sectors · {data.industryCount} industries ·{" "}
            {data.totalNames} names · {formatMarketCap(data.totalCap)} market cap
            {data.marketChange != null ? ` · universe ${formatPercent(data.marketChange)} today` : ""}
            {data.marketYtd != null ? ` · SPY ${formatPercent(data.marketYtd)} YTD` : ""}
          </p>
        </div>
        <a
          href="https://finance.yahoo.com/sectors/"
          target="_blank"
          rel="noreferrer"
          className="text-sm text-[var(--accent)]"
        >
          Yahoo layout reference
        </a>
      </div>

      <div className="heat-toolbar">
        <div className="text-sm">
          <span className="muted">Select a sector for a visual breakdown</span>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <button type="button" className={!sector ? "btn" : "btn-ghost"} onClick={openAll}>
              All sectors
            </button>
            {sector && (
              <>
                <span className="muted">/</span>
                <button
                  type="button"
                  className={!industry ? "btn" : "btn-ghost"}
                  onClick={() => openSector(sector.id)}
                >
                  {sector.name}
                </button>
              </>
            )}
            {industry && (
              <>
                <span className="muted">/</span>
                <span className="font-medium">{industry.name}</span>
              </>
            )}
          </div>
          <p className="mt-2 text-xs muted">
            Tile size is market cap. Color is day return vs the previous close.
            {hover && (
              <span className="ml-2 text-[var(--ink)]">
                {hover.kind === "stock"
                  ? `${hover.symbol}${hover.title ? ` · ${hover.title}` : ""}`
                  : hover.name}
                : {formatPercent(hover.changePercent)} · {formatMarketCap(hover.marketCap)}
                {hover.kind !== "stock" ? ` · ${hover.count} names` : ""}
              </span>
            )}
          </p>
        </div>
        <select
          className="select max-w-[260px]"
          value={sectorId ?? ""}
          onChange={(event) => {
            if (!event.target.value) openAll();
            else openSector(event.target.value);
          }}
        >
          <option value="">All sectors</option>
          {data.sectors.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      <div className="heat-split">
        <div className="heat-visual">
          <div ref={boardRef} className="heat-board">
            {rects.map((rect) => {
              const node = byId.get(rect.id);
              if (!node || rect.width < 2 || rect.height < 2) return null;
              const tone = heatColor(node.changePercent);
              const showName = rect.width >= 72 && rect.height >= 36;
              const showPct = rect.width >= 56 && rect.height >= 28;
              const inner = (
                <>
                  {showName && <span className="heat-name">{node.name}</span>}
                  {showPct && <span className="heat-pct">{formatPercent(node.changePercent)}</span>}
                </>
              );
              const style = {
                left: rect.x,
                top: rect.y,
                width: rect.width,
                height: rect.height,
                background: tone.bg,
                color: tone.fg,
              };
              if (node.kind === "stock" && node.symbol) {
                return (
                  <Link
                    key={node.id}
                    href={`/stock/${node.symbol}`}
                    className="heat-cell"
                    style={style}
                    title={`${node.symbol} ${node.title ? `· ${node.title}` : ""} ${formatPercent(node.changePercent)}`}
                    onMouseEnter={() => setHoverId(node.id)}
                    onMouseLeave={() => setHoverId((current) => (current === node.id ? null : current))}
                  >
                    {inner}
                  </Link>
                );
              }
              return (
                <button
                  key={node.id}
                  type="button"
                  className="heat-cell"
                  style={style}
                  onClick={() => onCellClick(node)}
                  title={`${node.name} ${formatPercent(node.changePercent)} · ${formatPercent(node.weight)} of this view`}
                  onMouseEnter={() => setHoverId(node.id)}
                  onMouseLeave={() => setHoverId((current) => (current === node.id ? null : current))}
                >
                  {inner}
                </button>
              );
            })}
          </div>
        </div>

        <div className="heat-list">
          <table className="table-grid">
            <thead>
              <tr>
                <SortTh
                  label="Sector"
                  column="name"
                  sortKey={tableSort.sortKey}
                  sortDir={tableSort.sortDir}
                  onSort={tableSort.toggle}
                />
                <SortTh
                  label="Market weight"
                  column="weight"
                  sortKey={tableSort.sortKey}
                  sortDir={tableSort.sortDir}
                  onSort={tableSort.toggle}
                  align="right"
                />
                <SortTh
                  label="YTD return"
                  column="ytdReturn"
                  sortKey={tableSort.sortKey}
                  sortDir={tableSort.sortDir}
                  onSort={tableSort.toggle}
                  align="right"
                />
              </tr>
            </thead>
            <tbody>
              {tableSort.rows.map((row) => (
                <tr
                  key={row.id}
                  className={row.id === sectorId ? "heat-row-active" : undefined}
                >
                  <td>
                    <button type="button" className="sort-th" onClick={() => openSector(row.id)}>
                      {row.name}
                    </button>
                  </td>
                  <td className="text-right">{formatWeight(row.weight)}</td>
                  <td className={`text-right ${signedClass(row.ytdReturn)}`}>
                    {formatPercent(row.ytdReturn)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="heat-legend">
        <span className="muted text-xs">Day return</span>
        {LEGEND.map((point) => {
          const tone = heatColor(point / 100);
          return (
            <span key={point} className="heat-swatch" style={{ background: tone.bg, color: tone.fg }}>
              {point <= -3 ? "≤ -3" : point >= 3 ? "≥ 3" : String(point)}
            </span>
          );
        })}
      </div>
    </section>
  );
}
