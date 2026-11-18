import { returnFromPrices } from "@/lib/format";
import { SECTORS } from "@/lib/universe";

export const MARKET_YTD_SYMBOL = "SPY";

export const SECTOR_ETFS: Record<(typeof SECTORS)[number], string> = {
  Technology: "XLK",
  "Communication Services": "XLC",
  "Consumer Cyclical": "XLY",
  "Consumer Defensive": "XLP",
  Energy: "XLE",
  "Financial Services": "XLF",
  Healthcare: "XLV",
  Industrials: "XLI",
  "Basic Materials": "XLB",
  "Real Estate": "XLRE",
  Utilities: "XLU",
};

export interface HeatNode {
  id: string;
  name: string;
  kind: "sector" | "industry" | "stock";
  marketCap: number;
  weight: number;
  changePercent: number | null;
  ytdReturn: number | null;
  count: number;
  symbol?: string;
  title?: string;
  children: HeatNode[];
}

export interface SectorHeatmapData {
  totalCap: number;
  totalNames: number;
  industryCount: number;
  marketChange: number | null;
  marketYtd: number | null;
  sectors: HeatNode[];
}

export interface SectorYtdLookup {
  marketYtd: number | null;
  bySector: Map<string, number | null>;
}

export interface HeatRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface HeatSource {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  marketCap: number | null;
  changePercent: number | null;
  price?: number | null;
  previousClose?: number | null;
}

function dayReturn(row: HeatSource): number | null {
  return returnFromPrices(row.price, row.previousClose) ?? row.changePercent;
}

function weightedChange(
  rows: Array<{ marketCap: number; changePercent: number | null }>,
): number | null {
  let weighted = 0;
  let cap = 0;
  for (const row of rows) {
    if (row.changePercent == null || row.marketCap <= 0) continue;
    weighted += row.changePercent * row.marketCap;
    cap += row.marketCap;
  }
  return cap > 0 ? weighted / cap : null;
}

function sectorRank(name: string): number {
  const index = SECTORS.indexOf(name as (typeof SECTORS)[number]);
  return index === -1 ? SECTORS.length : index;
}

export function buildSectorHeatmap(
  stocks: HeatSource[],
  ytd?: SectorYtdLookup | null,
): SectorHeatmapData {
  const usable = stocks.filter((row) => (row.marketCap ?? 0) > 0);
  const totalCap = usable.reduce((sum, row) => sum + (row.marketCap ?? 0), 0);
  const bySector = new Map<string, HeatSource[]>();

  for (const row of usable) {
    const sector = row.sector?.trim() || "Unknown";
    const bucket = bySector.get(sector) ?? [];
    bucket.push(row);
    bySector.set(sector, bucket);
  }

  const sectors: HeatNode[] = [...bySector.entries()]
    .map(([sector, rows]) => {
      const sectorCap = rows.reduce((sum, row) => sum + (row.marketCap ?? 0), 0);
      const byIndustry = new Map<string, HeatSource[]>();
      for (const row of rows) {
        const industry = row.industry?.trim() && row.industry !== "—" ? row.industry : "Unclassified";
        const bucket = byIndustry.get(industry) ?? [];
        bucket.push(row);
        byIndustry.set(industry, bucket);
      }

      const children: HeatNode[] = [...byIndustry.entries()]
        .map(([industry, names]) => {
          const industryCap = names.reduce((sum, row) => sum + (row.marketCap ?? 0), 0);
          const stocksInIndustry: HeatNode[] = names
            .map((row) => ({
              id: `${sector}::${industry}::${row.symbol}`,
              name: row.symbol,
              kind: "stock" as const,
              marketCap: row.marketCap ?? 0,
              weight: industryCap > 0 ? (row.marketCap ?? 0) / industryCap : 0,
              changePercent: dayReturn(row),
              ytdReturn: null,
              count: 1,
              symbol: row.symbol,
              title: row.name,
              children: [],
            }))
            .sort((a, b) => b.marketCap - a.marketCap);

          return {
            id: `${sector}::${industry}`,
            name: industry,
            kind: "industry" as const,
            marketCap: industryCap,
            weight: sectorCap > 0 ? industryCap / sectorCap : 0,
            changePercent: weightedChange(
              names.map((row) => ({
                marketCap: row.marketCap ?? 0,
                changePercent: dayReturn(row),
              })),
            ),
            ytdReturn: null,
            count: names.length,
            children: stocksInIndustry,
          };
        })
        .sort((a, b) => b.marketCap - a.marketCap);

      return {
        id: sector,
        name: sector,
        kind: "sector" as const,
        marketCap: sectorCap,
        weight: totalCap > 0 ? sectorCap / totalCap : 0,
        changePercent: weightedChange(
          rows.map((row) => ({
            marketCap: row.marketCap ?? 0,
            changePercent: dayReturn(row),
          })),
        ),
        ytdReturn: ytd?.bySector.get(sector) ?? null,
        count: rows.length,
        children,
      };
    })
    .sort((a, b) => {
      const capDelta = b.marketCap - a.marketCap;
      if (capDelta !== 0) return capDelta;
      return sectorRank(a.name) - sectorRank(b.name);
    });

  return {
    totalCap,
    totalNames: usable.length,
    industryCount: sectors.reduce((sum, sector) => sum + sector.children.length, 0),
    marketChange: weightedChange(
      usable.map((row) => ({
        marketCap: row.marketCap ?? 0,
        changePercent: dayReturn(row),
      })),
    ),
    marketYtd: ytd?.marketYtd ?? null,
    sectors,
  };
}

function worstAspect(rowArea: number, rowMin: number, rowMax: number, shortSide: number): number {
  if (rowArea <= 0 || rowMin <= 0 || shortSide <= 0) return Infinity;
  const s = rowArea;
  const w = shortSide;
  return Math.max((w * w * rowMax) / (s * s), (s * s) / (w * w * rowMin));
}

export function layoutTreemap(
  nodes: HeatNode[],
  width: number,
  height: number,
  gap = 2,
): HeatRect[] {
  const items = nodes.filter((node) => node.marketCap > 0).sort((a, b) => b.marketCap - a.marketCap);
  const total = items.reduce((sum, node) => sum + node.marketCap, 0);
  if (!items.length || total <= 0 || width <= 0 || height <= 0) return [];

  const scaled = items.map((node) => ({
    id: node.id,
    area: (node.marketCap / total) * width * height,
  }));
  const rects: HeatRect[] = [];

  function place(
    list: Array<{ id: string; area: number }>,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    if (!list.length || w <= 0 || h <= 0) return;
    if (list.length === 1) {
      rects.push({
        id: list[0].id,
        x,
        y,
        width: w,
        height: h,
      });
      return;
    }

    const vertical = w >= h;
    const short = vertical ? h : w;
    const row: Array<{ id: string; area: number }> = [];
    let rowArea = 0;
    let index = 0;

    while (index < list.length) {
      const next = list[index];
      if (!row.length) {
        row.push(next);
        rowArea += next.area;
        index += 1;
        continue;
      }
      const currentMin = Math.min(...row.map((item) => item.area));
      const currentMax = Math.max(...row.map((item) => item.area));
      const currentWorst = worstAspect(rowArea, currentMin, currentMax, short);
      const nextMin = Math.min(currentMin, next.area);
      const nextMax = Math.max(currentMax, next.area);
      const nextWorst = worstAspect(rowArea + next.area, nextMin, nextMax, short);
      if (nextWorst <= currentWorst) {
        row.push(next);
        rowArea += next.area;
        index += 1;
      } else {
        break;
      }
    }

    const thickness = short > 0 ? rowArea / short : 0;
    let offset = 0;
    for (const item of row) {
      const side = thickness > 0 ? item.area / thickness : 0;
      rects.push(
        vertical
          ? { id: item.id, x, y: y + offset, width: thickness, height: side }
          : { id: item.id, x: x + offset, y, width: side, height: thickness },
      );
      offset += side;
    }

    const rest = list.slice(index);
    if (!rest.length) return;
    if (vertical) place(rest, x + thickness, y, Math.max(w - thickness, 0), h);
    else place(rest, x, y + thickness, w, Math.max(h - thickness, 0));
  }

  place(scaled, 0, 0, width, height);

  return rects.map((rect) => ({
    id: rect.id,
    x: rect.x + gap / 2,
    y: rect.y + gap / 2,
    width: Math.max(rect.width - gap, 0),
    height: Math.max(rect.height - gap, 0),
  }));
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const value = hex.replace("#", "");
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0"))
    .join("")}`;
}

function mixHex(left: string, right: string, t: number): string {
  const from = parseHex(left);
  const to = parseHex(right);
  return toHex(
    from.r + (to.r - from.r) * t,
    from.g + (to.g - from.g) * t,
    from.b + (to.b - from.b) * t,
  );
}

function textOn(bg: string): string {
  const { r, g, b } = parseHex(bg);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.58 ? "#1b1b1b" : "#ffffff";
}

export function heatColor(changePercent: number | null): { bg: string; fg: string } {
  if (changePercent == null || Number.isNaN(changePercent)) {
    return { bg: "#b0b0b0", fg: "#1b1b1b" };
  }
  const pct = Math.max(-3, Math.min(3, changePercent * 100));
  const stops = [
    { at: -3, bg: "#8a1414" },
    { at: -2, bg: "#e03c3c" },
    { at: -1, bg: "#f4b4b4" },
    { at: 0, bg: "#b3b3b3" },
    { at: 1, bg: "#a6dbb0" },
    { at: 2, bg: "#2f9e4a" },
    { at: 3, bg: "#0f6b2e" },
  ];
  let bg = stops[stops.length - 1].bg;
  for (let i = 1; i < stops.length; i += 1) {
    const left = stops[i - 1];
    const right = stops[i];
    if (pct <= right.at) {
      const span = right.at - left.at;
      const t = span === 0 ? 0 : (pct - left.at) / span;
      bg = mixHex(left.bg, right.bg, t);
      break;
    }
  }
  return { bg, fg: textOn(bg) };
}
