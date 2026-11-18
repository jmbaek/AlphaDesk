import { readCacheStaleOk } from "@/lib/cache";
import { normalizeSymbol } from "@/lib/format";
import { jsonError, jsonOk } from "@/lib/http";
import { getUniverseView } from "@/lib/snapshots";
import { sparklineChange, sparklineCloses } from "@/lib/sparkline";
import { readStore } from "@/lib/store";
import type { ChartPoint, QuantRating, RankedStock } from "@/lib/types";
import { getChart } from "@/lib/yahoo";

export const dynamic = "force-dynamic";

const LIQUID_ETFS: Array<{ symbol: string; name: string; sector: string }> = [
  { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", sector: "ETF" },
  { symbol: "QQQ", name: "Invesco QQQ Trust", sector: "ETF" },
  { symbol: "IWM", name: "iShares Russell 2000 ETF", sector: "ETF" },
  { symbol: "DIA", name: "SPDR Dow Jones Industrial Average ETF", sector: "ETF" },
  { symbol: "SMH", name: "VanEck Semiconductor ETF", sector: "ETF" },
  { symbol: "XLK", name: "Technology Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLF", name: "Financial Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLE", name: "Energy Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLV", name: "Health Care Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLI", name: "Industrial Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLC", name: "Communication Services Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLY", name: "Consumer Discretionary Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLP", name: "Consumer Staples Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLU", name: "Utilities Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLB", name: "Materials Select Sector SPDR Fund", sector: "ETF" },
  { symbol: "XLRE", name: "Real Estate Select Sector SPDR Fund", sector: "ETF" },
];

export interface StrategyCandidate {
  symbol: string;
  name: string;
  sector: string;
  quoteType: string;
  price: number;
  changePercent: number | null;
  marketCap: number | null;
  avgVolume: number | null;
  resistance: number;
  support: number;
  distToResPct: number;
  baseDepthPct: number;
  ceilingTouches: number;
  ema20: number;
  priceAboveEmaPct: number;
  emaSlopePct: number;
  sma50: number;
  volRatio: number;
  t1Stop: number;
  t1Limit: number;
  t2Limit: number;
  stopPrice: number;
  setupScore: number;
  daysToEarnings: number | null;
  quantRating: QuantRating | null;
  wallStreet: QuantRating | null;
  isWatchlist: boolean;
  isPortfolio: boolean;
  sparkline: number[];
  sparklineChange: number | null;
}

export interface RegimeStatus {
  symbol: string;
  name: string;
  price: number;
  ema20: number;
  sma50: number;
  emaSlopePct: number;
  aboveEma20: boolean;
  aboveSma50: boolean;
  emaRising: boolean;
  bullish: boolean;
}

interface PoolMeta {
  symbol: string;
  name: string;
  sector: string;
  quoteType: string;
  marketCap: number | null;
  avgVolume: number | null;
  changePercent: number | null;
  earningsDate: string | null;
  quantRating: QuantRating | null;
  wallStreet: QuantRating | null;
  isWatchlist: boolean;
  isPortfolio: boolean;
}

// In-memory chart cache and scan progress state
const chartMemoryCache = new Map<string, ChartPoint[]>();
let initialDiskHydrated = false;

const scanProgress: {
  running: boolean;
  completedOnce: boolean;
  scanned: number;
  total: number;
  currentSymbol: string | null;
  activeSymbols: Set<string>;
} = {
  running: false,
  completedOnce: false,
  scanned: 0,
  total: 0,
  currentSymbol: null,
  activeSymbols: new Set(),
};

function computeEmaSeries(closes: number[], period = 20): number[] {
  if (closes.length < period) return [];
  const k = 2 / (period + 1);
  const ema = new Array<number>(closes.length).fill(0);
  let sum = 0;
  for (let i = 0; i < period; i += 1) {
    sum += closes[i];
  }
  ema[period - 1] = sum / period;
  for (let i = period; i < closes.length; i += 1) {
    ema[i] = closes[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function getMarketDateYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getDaysUntil(isoDateStr: string | null | undefined, todayYmd: string): number | null {
  if (!isoDateStr) return null;
  const parsed = new Date(isoDateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const targetYmd = getMarketDateYmd(parsed);
  const tToday = new Date(todayYmd + "T00:00:00Z").getTime();
  const tTarget = new Date(targetYmd + "T00:00:00Z").getTime();
  return Math.round((tTarget - tToday) / (24 * 60 * 60 * 1000));
}

function evaluateRegime(symbol: string, name: string, points: ChartPoint[]): RegimeStatus | null {
  if (points.length < 55) return null;
  const closes = points.map((p) => p.close);
  const n = closes.length;
  const price = closes[n - 1];
  const emaSeries = computeEmaSeries(closes, 20);
  const ema20 = emaSeries[n - 1];
  const prevEma20 = emaSeries[n - 6];
  const emaSlopePct = prevEma20 > 0 ? ((ema20 - prevEma20) / prevEma20) * 100 : 0;
  const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / 50;

  const aboveEma20 = price >= ema20;
  const aboveSma50 = price >= sma50;
  const emaRising = emaSlopePct > 0;

  return {
    symbol,
    name,
    price: +price.toFixed(2),
    ema20: +ema20.toFixed(2),
    sma50: +sma50.toFixed(2),
    emaSlopePct: +emaSlopePct.toFixed(2),
    aboveEma20,
    aboveSma50,
    emaRising,
    bullish: aboveEma20 && aboveSma50 && emaRising,
  };
}

function evaluateChart(
  meta: PoolMeta,
  points: ChartPoint[],
  todayYmd: string,
): StrategyCandidate | null {
  if (points.length < 55) return null;

  const closes = points.map((p) => p.close);
  const highs = points.map((p) => p.high ?? p.close);
  const lows = points.map((p) => p.low ?? p.close);
  const vols = points.map((p) => p.volume ?? 0);
  const n = points.length;

  const price = closes[n - 1];
  if (!Number.isFinite(price) || price < 10) return null;

  const prevClose = closes[n - 2];
  const computedChangePct =
    meta.changePercent ?? (prevClose > 0 ? (price - prevClose) / prevClose : null);

  // 20-Day EMA & 50-Day SMA
  const emaSeries = computeEmaSeries(closes, 20);
  const ema20 = emaSeries[n - 1];
  const prevEma20 = emaSeries[n - 6];
  if (!ema20 || !prevEma20) return null;

  const emaSlopePct = ((ema20 - prevEma20) / prevEma20) * 100;
  const priceAboveEmaPct = ((price - ema20) / ema20) * 100;
  const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / 50;

  // Criterion 2a: Price must be above a rising 20-day EMA
  if (price < ema20 || emaSlopePct <= 0) return null;

  // Criterion 1: 2+ week (10–14 trading days) sideways consolidation base near flat resistance ceiling
  const baseWindow = 12;
  const baseHighs = highs.slice(-baseWindow);
  const baseLows = lows.slice(-baseWindow);
  const baseCloses = closes.slice(-baseWindow);

  const sortedHighs = [...baseHighs].sort((a, b) => b - a);
  const highestHigh = sortedHighs[0];
  const secondHigh = sortedHighs[1] ?? highestHigh;
  const maxBaseClose = Math.max(...baseCloses);

  const resistance = Math.max(secondHigh, maxBaseClose);
  if (resistance <= 0) return null;

  if ((highestHigh - resistance) / resistance > 0.035) return null;

  const ceilingTouches = highs
    .slice(-15)
    .filter((h) => Math.abs(resistance - h) / resistance <= 0.015).length;

  const support = Math.min(...baseLows.slice(-10));
  const baseDepthPct = ((resistance - support) / resistance) * 100;
  const distToResPct = ((resistance - price) / resistance) * 100;

  if (baseDepthPct > 15 || baseDepthPct < 1.2) return null;
  if (distToResPct < -1.0 || distToResPct > 6.0) return null;

  // Criterion 2b: Quiet, contracting volume inside the base vs 50-day average
  const validVols50 = vols.slice(-50).filter((v) => v > 0);
  const vol50d = validVols50.length
    ? validVols50.reduce((a, b) => a + b, 0) / validVols50.length
    : 0;
  const vol5d = vols.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const vol10dMedian = median(vols.slice(-10).filter((v) => v > 0));
  const quietBaseVol = vol10dMedian > 0 ? Math.min(vol5d, vol10dMedian) : vol5d;
  const volRatio = vol50d > 0 ? quietBaseVol / vol50d : 1;

  if (volRatio > 1.15) return null;

  const t1Stop = +(resistance * 1.0025).toFixed(2);
  const t1Limit = +(resistance * 1.01).toFixed(2);
  const t2Limit = +(resistance * 1.001).toFixed(2);
  const blendedEntry = (t1Stop + t2Limit) / 2;
  const stopPrice = +(blendedEntry * 0.96).toFixed(2);

  const tightnessScore = Math.max(0, Math.min(30, 30 - Math.max(0, baseDepthPct - 4) * 3));
  const proxDiff = Math.abs(Math.max(0, distToResPct) - 0.8);
  const proximityScore = Math.max(0, Math.min(30, 30 - proxDiff * 6));
  const volScore = Math.max(0, Math.min(25, (1.1 - volRatio) * 55));
  const touchScore = Math.min(9, ceilingTouches * 3);
  const emaScore = Math.min(6, emaSlopePct * 3);
  const setupScore = Math.round(
    tightnessScore + proximityScore + volScore + touchScore + emaScore,
  );

  const sparkline = sparklineCloses(points);

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    quoteType: meta.quoteType,
    price: +price.toFixed(2),
    changePercent: computedChangePct,
    marketCap: meta.marketCap,
    avgVolume: meta.avgVolume || (vol50d > 0 ? Math.round(vol50d) : null),
    resistance: +resistance.toFixed(2),
    support: +support.toFixed(2),
    distToResPct: +distToResPct.toFixed(2),
    baseDepthPct: +baseDepthPct.toFixed(2),
    ceilingTouches,
    ema20: +ema20.toFixed(2),
    priceAboveEmaPct: +priceAboveEmaPct.toFixed(2),
    emaSlopePct: +emaSlopePct.toFixed(2),
    sma50: +sma50.toFixed(2),
    volRatio: +volRatio.toFixed(2),
    t1Stop,
    t1Limit,
    t2Limit,
    stopPrice,
    setupScore,
    daysToEarnings: getDaysUntil(meta.earningsDate, todayYmd),
    quantRating: meta.quantRating,
    wallStreet: meta.wallStreet,
    isWatchlist: meta.isWatchlist,
    isPortfolio: meta.isPortfolio,
    sparkline,
    sparklineChange: sparklineChange(sparkline),
  };
}

function startFullScan(poolMetas: PoolMeta[]): void {
  if (scanProgress.running) return;

  scanProgress.running = true;
  scanProgress.scanned = 0;
  scanProgress.total = poolMetas.length;
  scanProgress.currentSymbol = poolMetas[0]?.symbol ?? null;
  scanProgress.activeSymbols.clear();

  void (async () => {
    try {
      const concurrency = 12;
      for (let i = 0; i < poolMetas.length; i += concurrency) {
        const batch = poolMetas.slice(i, i + concurrency);
        let hadNetworkFetch = false;

        await Promise.all(
          batch.map(async (meta) => {
            scanProgress.currentSymbol = meta.symbol;
            try {
              const cached = await readCacheStaleOk<ChartPoint[]>(`chart:${meta.symbol}:1y`);
              if (cached.value && cached.value.length >= 55 && !cached.stale) {
                chartMemoryCache.set(meta.symbol, cached.value);
              } else {
                hadNetworkFetch = true;
                const live = await getChart(meta.symbol, "1y");
                if (live && live.length >= 55) {
                  chartMemoryCache.set(meta.symbol, live);
                } else if (cached.value && cached.value.length >= 55) {
                  chartMemoryCache.set(meta.symbol, cached.value);
                }
              }
            } catch {
              // Keep existing memory/disk cache if fetch fails
            } finally {
              scanProgress.activeSymbols.add(meta.symbol);
              scanProgress.scanned += 1;
            }
          }),
        );

        // If the entire batch was already warm in disk cache, yield briefly so the progress meter updates smoothly
        if (!hadNetworkFetch) {
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
      }
    } finally {
      scanProgress.running = false;
      scanProgress.completedOnce = true;
      scanProgress.currentSymbol = null;
    }
  })();
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get("refresh") === "1";

    const [universeView, store] = await Promise.all([
      getUniverseView(),
      readStore(),
    ]);

    const watchlistSymbols = new Set(
      store.watchlists.flatMap((w) => w.symbols.map(normalizeSymbol)).filter(Boolean),
    );
    const portfolioSymbols = new Set(
      store.portfolios
        .flatMap((p) => p.holdings.map((h) => normalizeSymbol(h.symbol)))
        .filter(Boolean),
    );

    const todayYmd = getMarketDateYmd();

    // Build liquid candidate pool: Major ETFs + liquid US universe stocks
    const stockMap = new Map<string, RankedStock>();
    for (const s of universeView.stocks) {
      stockMap.set(normalizeSymbol(s.symbol), s);
    }

    const poolMetas: PoolMeta[] = [];
    const seen = new Set<string>();

    for (const etf of LIQUID_ETFS) {
      const sym = normalizeSymbol(etf.symbol);
      seen.add(sym);
      const match = stockMap.get(sym);
      poolMetas.push({
        symbol: sym,
        name: match?.name || etf.name,
        sector: "ETF",
        quoteType: "ETF",
        marketCap: match?.marketCap ?? null,
        avgVolume: match?.avgVolume ?? null,
        changePercent: match?.changePercent ?? null,
        earningsDate: null,
        quantRating: match?.quant?.rating ?? null,
        wallStreet: match?.wallStreet ?? null,
        isWatchlist: watchlistSymbols.has(sym),
        isPortfolio: portfolioSymbols.has(sym),
      });
    }

    for (const s of universeView.stocks) {
      const sym = normalizeSymbol(s.symbol);
      if (seen.has(sym)) continue;
      const isMy = watchlistSymbols.has(sym) || portfolioSymbols.has(sym);
      const isLiquid =
        (s.marketCap ?? 0) >= 2e9 &&
        ((s.avgVolume ?? s.volume ?? 0) >= 400_000 || (s.marketCap ?? 0) >= 10e9);
      if (!isLiquid && !isMy) continue;

      seen.add(sym);
      poolMetas.push({
        symbol: sym,
        name: s.name,
        sector: s.sector || "—",
        quoteType: s.quoteType || "EQUITY",
        marketCap: s.marketCap,
        avgVolume: s.avgVolume ?? s.volume,
        changePercent: s.changePercent,
        earningsDate: s.earningsDate,
        quantRating: s.quant?.rating ?? null,
        wallStreet: s.wallStreet,
        isWatchlist: watchlistSymbols.has(sym),
        isPortfolio: portfolioSymbols.has(sym),
      });
    }

    // Hydrate memory cache from disk once on server startup
    if (!initialDiskHydrated) {
      initialDiskHydrated = true;
      await Promise.all(
        poolMetas.map(async (meta) => {
          const cached = await readCacheStaleOk<ChartPoint[]>(`chart:${meta.symbol}:1y`);
          if (cached.value && cached.value.length >= 55) {
            chartMemoryCache.set(meta.symbol, cached.value);
          }
        }),
      );
    }

    // Start full 999-ticker scan only once on first screener open, or when refresh=1 is explicitly clicked
    if (refresh || (!scanProgress.running && !scanProgress.completedOnce)) {
      startFullScan(poolMetas);
    }

    // Ensure SPY & QQQ regime statuses are available
    const [spyPoints, qqqPoints] = await Promise.all([
      chartMemoryCache.get("SPY")
        ? Promise.resolve(chartMemoryCache.get("SPY")!)
        : readCacheStaleOk<ChartPoint[]>("chart:SPY:1y").then((c) =>
            c.value?.length ? c.value : getChart("SPY", "1y").catch(() => [] as ChartPoint[]),
          ),
      chartMemoryCache.get("QQQ")
        ? Promise.resolve(chartMemoryCache.get("QQQ")!)
        : readCacheStaleOk<ChartPoint[]>("chart:QQQ:1y").then((c) =>
            c.value?.length ? c.value : getChart("QQQ", "1y").catch(() => [] as ChartPoint[]),
          ),
    ]);

    if (spyPoints.length >= 55) chartMemoryCache.set("SPY", spyPoints);
    if (qqqPoints.length >= 55) chartMemoryCache.set("QQQ", qqqPoints);

    const regimes: RegimeStatus[] = [
      evaluateRegime("SPY", "S&P 500 ETF", spyPoints),
      evaluateRegime("QQQ", "Nasdaq 100 ETF", qqqPoints),
    ].filter((r): r is RegimeStatus => Boolean(r));

    const candidates: StrategyCandidate[] = [];
    for (const meta of poolMetas) {
      // During an active refresh scan, only include tickers scanned so far in this run
      if (scanProgress.running && !scanProgress.activeSymbols.has(meta.symbol)) {
        continue;
      }
      const pts = chartMemoryCache.get(meta.symbol);
      if (!pts) continue;
      const evaluated = evaluateChart(meta, pts, todayYmd);
      if (evaluated) {
        candidates.push(evaluated);
      }
    }

    candidates.sort((a, b) => b.setupScore - a.setupScore);

    const scannedCount = scanProgress.running
      ? scanProgress.scanned
      : scanProgress.completedOnce
        ? poolMetas.length
        : chartMemoryCache.size;

    return jsonOk({
      candidates,
      regimes,
      scanning: scanProgress.running,
      scannedCount,
      totalPoolCount: poolMetas.length,
      currentSymbol: scanProgress.currentSymbol,
      today: todayYmd,
      updatedAt: universeView.updatedAt,
    });
  } catch (error) {
    console.error("GET /api/strategy error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Failed to run strategy screener",
      500,
    );
  }
}
