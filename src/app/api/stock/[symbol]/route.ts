import { jsonError, jsonOk } from "@/lib/http";
import { analyzeSymbol, loadFinancialRows } from "@/lib/snapshots";
import { getChart, getStockNews } from "@/lib/yahoo";
import { readStore } from "@/lib/store";
import { normalizeSymbol } from "@/lib/format";

import type { ChartRange } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VALID_RANGES: Set<string> = new Set([
  "1d",
  "5d",
  "10d",
  "1m",
  "3m",
  "6m",
  "1y",
  "5y",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> },
) {
  try {
    const { symbol: rawSymbol } = await context.params;
    const symbol = normalizeSymbol(rawSymbol);

    if (!symbol) {
      return jsonError("Symbol required", 400);
    }

    const { searchParams } = new URL(request.url);
    const rawRange = (searchParams.get("range") || "5y").toLowerCase();
    const range: ChartRange = VALID_RANGES.has(rawRange)
      ? (rawRange as ChartRange)
      : "5y";

    const chartOnly = searchParams.get("chartOnly") === "1" || searchParams.get("chart") === "1";
    if (chartOnly) {
      const points = await getChart(symbol, range).catch((err) => {
        console.warn(`Chart fetch failed for ${symbol}:`, err);
        return [];
      });
      return jsonOk({ symbol, range, points });
    }

    const force = searchParams.get("force") === "1" || searchParams.get("refresh") === "1";

    const [analyzed, chart, financials, news, store] = await Promise.all([
      analyzeSymbol(symbol, force),
      getChart(symbol, range, force).catch((err) => {
        console.warn(`Chart fetch failed for ${symbol}:`, err);
        return [];
      }),
      loadFinancialRows(symbol).catch((err) => {
        console.warn(`Financials fetch failed for ${symbol}:`, err);
        return [];
      }),
      getStockNews(symbol).catch((err) => {
        console.warn(`News fetch failed for ${symbol}:`, err);
        return [];
      }),
      readStore(),
    ]);

    const isWatched = store.watchlists.some((wl) =>
      wl.symbols.map(normalizeSymbol).includes(symbol),
    );
    const notes = store.notes.filter(
      (n) => normalizeSymbol(n.symbol) === symbol,
    );
    const alerts = store.alerts.filter(
      (a) => normalizeSymbol(a.symbol) === symbol,
    );

    return jsonOk({
      ...analyzed,
      chart,
      financials,
      news,
      isWatched,
      notes,
      alerts,
    });
  } catch (error) {
    console.error(`GET /api/stock/[symbol] error:`, error);
    return jsonError(
      error instanceof Error ? error.message : "Failed to load stock data",
      500,
    );
  }
}
