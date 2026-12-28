import { getUniverseView } from "@/lib/snapshots";
import { readStore } from "@/lib/store";
import type { RankedStock } from "@/lib/types";
import { overlayLiveQuotes, liveQuoteFields, type QuoteLike } from "@/lib/live-quotes";
import { buildSectorHeatmap, type SectorHeatmapData } from "@/lib/heatmap";
import { loadSectorYtd } from "@/lib/sector-ytd";
import { attachSparkline, loadSparklines } from "@/lib/sparkline";
import { INDEX_SYMBOLS } from "@/lib/universe";
import { getQuotes, getScreener } from "@/lib/yahoo";

export { type QuoteLike } from "@/lib/live-quotes";

export interface MarketMover {
  symbol: string;
  name: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  marketCap: number | null;
  sparkline?: number[];
  sparklineChange?: number | null;
}

export interface MarketPayload {
  indices: Array<MarketMover & { name: string }>;
  gainers: MarketMover[];
  losers: MarketMover[];
  actives: MarketMover[];
  watchlist: MarketMover[];
  topQuant: RankedStock[];
  topValue: RankedStock[];
  topDividend: RankedStock[];
  heatmap: SectorHeatmapData;
  universeReady: boolean;
  universeSize: number;
  universeUpdatedAt: string | null;
  universeFileName: string | null;
  marketUpdatedAt: string;
  error?: string;
}

export function mapQuote(quote?: QuoteLike | null): MarketMover {
  const live = liveQuoteFields(quote);
  return {
    symbol: quote?.symbol ?? "",
    name: quote?.longName || quote?.shortName || quote?.symbol || "",
    price: live.price,
    change: live.change,
    changePercent: live.changePercent,
    marketCap: live.marketCap,
  };
}

async function settled<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.error("Market data source failed:", error);
    return fallback;
  }
}

export async function getMarketPayload(force = false): Promise<MarketPayload> {
  const store = await readStore();
  const watchSymbols = store.watchlists[0]?.symbols ?? [];

  const [indexQuotes, gainers, losers, actives, universeView, watchQuotes] =
    await Promise.all([
      settled(getQuotes(INDEX_SYMBOLS.map((item) => item.symbol), force), []),
      settled(getScreener("day_gainers", 10, force), null),
      settled(getScreener("day_losers", 10, force), null),
      settled(getScreener("most_actives", 10, force), null),
      settled(getUniverseView(), { stocks: [], updatedAt: null, fileName: null }),
      watchSymbols.length ? settled(getQuotes(watchSymbols, force), []) : Promise.resolve([]),
    ]);

  const indices = INDEX_SYMBOLS.map((item) => {
    const quote = indexQuotes.find((row) => row.symbol === item.symbol) as QuoteLike | undefined;
    return {
      ...mapQuote(quote ?? { symbol: item.symbol }),
      symbol: item.symbol,
      name: item.name,
    };
  });

  const [universe, sectorYtd, watchSparklines] = await Promise.all([
    overlayLiveQuotes(universeView.stocks, force),
    loadSectorYtd(force),
    watchSymbols.length
      ? settled(loadSparklines(watchSymbols, force), new Map<string, number[]>())
      : Promise.resolve(new Map<string, number[]>()),
  ]);
  const heatmap = buildSectorHeatmap(universe, sectorYtd);
  const topQuant = universe.slice(0, 8);
  const topValue = [...universe]
    .filter((item) => item.quant.factors.value.grade)
    .sort((a, b) => (b.quant.factors.value.score ?? 0) - (a.quant.factors.value.score ?? 0))
    .slice(0, 6);
  const topDividend = [...universe]
    .filter((item) => (item.dividendYield ?? 0) > 0.02)
    .sort((a, b) => b.quant.score - a.quant.score)
    .slice(0, 6);

  const gainerQuotes = (gainers as { quotes?: QuoteLike[] } | null)?.quotes ?? [];
  const loserQuotes = (losers as { quotes?: QuoteLike[] } | null)?.quotes ?? [];
  const activeQuotes = (actives as { quotes?: QuoteLike[] } | null)?.quotes ?? [];

  return {
    indices,
    gainers: gainerQuotes.map(mapQuote),
    losers: loserQuotes.map(mapQuote),
    actives: activeQuotes.map(mapQuote),
    watchlist: (watchQuotes as QuoteLike[])
      .map(mapQuote)
      .map((row) => attachSparkline(row, watchSparklines)),
    topQuant,
    topValue,
    topDividend,
    heatmap,
    universeReady: universe.length > 0,
    universeSize: universe.length,
    universeUpdatedAt: universeView.updatedAt,
    universeFileName: universeView.fileName,
    marketUpdatedAt: new Date().toISOString(),
  };
}
