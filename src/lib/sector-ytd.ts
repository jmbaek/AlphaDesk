import { asNumber, normalizeSymbol, returnFromPrices } from "@/lib/format";
import { MARKET_YTD_SYMBOL, SECTOR_ETFS, type SectorYtdLookup } from "@/lib/heatmap";
import type { ChartPoint } from "@/lib/types";
import { getChart, getQuotes } from "@/lib/yahoo";

function ytdFromChart(points: ChartPoint[], livePrice: number | null): number | null {
  if (!points.length) return null;
  const year = new Date().getFullYear();
  let lastPrevYear: ChartPoint | null = null;
  let firstThisYear: ChartPoint | null = null;
  for (const point of points) {
    const pointYear = new Date(point.date).getFullYear();
    if (pointYear < year) lastPrevYear = point;
    else if (!firstThisYear) firstThisYear = point;
  }
  const start = lastPrevYear?.close ?? firstThisYear?.close ?? null;
  const end = livePrice ?? points.at(-1)?.close ?? null;
  return returnFromPrices(end, start);
}

function ytdFromQuote(value: unknown): number | null {
  const raw = asNumber(value);
  if (raw == null) return null;
  return Math.abs(raw) > 1.5 ? raw / 100 : raw;
}

export async function loadSectorYtd(force = false): Promise<SectorYtdLookup> {
  const symbols = [...new Set([...Object.values(SECTOR_ETFS), MARKET_YTD_SYMBOL])];
  try {
    const [quotes, charts] = await Promise.all([
      getQuotes(symbols, force),
      Promise.all(
        symbols.map(async (symbol) => {
          try {
            return await getChart(symbol, "1y", force);
          } catch (error) {
            console.warn(`YTD chart failed for ${symbol}:`, error);
            return [] as ChartPoint[];
          }
        }),
      ),
    ]);

    function forSymbol(symbol: string): number | null {
      const quote = quotes.find((row) => normalizeSymbol(row.symbol ?? "") === symbol);
      const livePrice = asNumber(quote?.regularMarketPrice);
      const points = charts[symbols.indexOf(symbol)] ?? [];
      return ytdFromChart(points, livePrice) ?? ytdFromQuote(quote?.ytdReturn);
    }

    const bySector = new Map<string, number | null>();
    for (const [sector, etf] of Object.entries(SECTOR_ETFS)) {
      bySector.set(sector, forSymbol(etf));
    }
    return { marketYtd: forSymbol(MARKET_YTD_SYMBOL), bySector };
  } catch (error) {
    console.error("Sector YTD load failed:", error);
    return { marketYtd: null, bySector: new Map() };
  }
}
