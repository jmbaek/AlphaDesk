import fs from "node:fs/promises";
import path from "node:path";
import { readCacheStaleOk } from "../src/lib/cache";
import { normalizeSymbol } from "../src/lib/format";
import { liveQuoteFields, type QuoteLike } from "../src/lib/live-quotes";
import { getMarketPayload } from "../src/lib/market";
import { fetchSectorNews } from "../src/lib/news";
import { getUniverseView, parseEarningsCall } from "../src/lib/snapshots";
import {
  attachSparkline,
  loadSparklines,
  sparklineChange,
  sparklineCloses,
  sparklineForRow,
} from "../src/lib/sparkline";
import { readStore } from "../src/lib/store";
import type {
  ChartPoint,
  QuantRating,
  RankedStock,
  RegimeStatus,
  StrategyCandidate,
} from "../src/lib/types";
import { UNIVERSE } from "../src/lib/universe";
import { getChart, getQuotes } from "../src/lib/yahoo";

const OUT_DIR = path.join(process.cwd(), "public", "static-data");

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

const BOND_ETF_SYMBOLS = [
  "BND",
  "FBND",
  "VGIT",
  "VCIT",
  "SCHP",
  "VMBS",
  "VTEB",
  "BNDX",
  "JAAA",
  "USHY",
];

const TREASURY_SYMBOLS = ["^IRX", "^FVX", "^TNX", "^TYX"];
const TREASURY_LABELS: Record<string, string> = {
  "^IRX": "3-Month T-Bill",
  "^FVX": "5-Year Treasury",
  "^TNX": "10-Year Treasury",
  "^TYX": "30-Year Treasury",
};

function getMarketDateYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getDaysUntil(targetYmd: string, todayYmd: string): number {
  const tToday = new Date(todayYmd + "T00:00:00Z").getTime();
  const tTarget = new Date(targetYmd + "T00:00:00Z").getTime();
  return Math.round((tTarget - tToday) / (24 * 60 * 60 * 1000));
}

function computeEmaSeries(closes: number[], period = 20): number[] {
  if (closes.length < period) return [];
  const k = 2 / (period + 1);
  const ema = new Array<number>(closes.length).fill(0);
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += closes[i];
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
  return {
    symbol,
    name,
    price: +price.toFixed(2),
    ema20: +ema20.toFixed(2),
    sma50: +sma50.toFixed(2),
    emaSlopePct: +emaSlopePct.toFixed(2),
    aboveEma20: price >= ema20,
    aboveSma50: price >= sma50,
    emaRising: emaSlopePct > 0,
    bullish: price >= ema20 && price >= sma50 && emaSlopePct > 0,
  };
}

function evaluateStrategyChart(
  meta: {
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
  },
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

  const emaSeries = computeEmaSeries(closes, 20);
  const ema20 = emaSeries[n - 1];
  const prevEma20 = emaSeries[n - 6];
  if (!ema20 || !prevEma20) return null;

  const emaSlopePct = ((ema20 - prevEma20) / prevEma20) * 100;
  const priceAboveEmaPct = ((price - ema20) / ema20) * 100;
  const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / 50;
  if (price < ema20 || emaSlopePct <= 0) return null;

  const baseHighs = highs.slice(-12);
  const baseLows = lows.slice(-12);
  const baseCloses = closes.slice(-12);
  const sortedHighs = [...baseHighs].sort((a, b) => b - a);
  const highestHigh = sortedHighs[0];
  const secondHigh = sortedHighs[1] ?? highestHigh;
  const resistance = Math.max(secondHigh, Math.max(...baseCloses));
  if (resistance <= 0 || (highestHigh - resistance) / resistance > 0.035) return null;

  const ceilingTouches = highs
    .slice(-15)
    .filter((h) => Math.abs(resistance - h) / resistance <= 0.015).length;
  const support = Math.min(...baseLows.slice(-10));
  const baseDepthPct = ((resistance - support) / resistance) * 100;
  const distToResPct = ((resistance - price) / resistance) * 100;
  if (baseDepthPct > 15 || baseDepthPct < 1.2) return null;
  if (distToResPct < -1.0 || distToResPct > 6.0) return null;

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

  let daysToEarnings: number | null = null;
  if (meta.earningsDate) {
    const parsed = new Date(meta.earningsDate);
    if (!Number.isNaN(parsed.getTime())) {
      daysToEarnings = getDaysUntil(getMarketDateYmd(parsed), todayYmd);
    }
  }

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
    daysToEarnings,
    quantRating: meta.quantRating,
    wallStreet: meta.wallStreet,
    isWatchlist: meta.isWatchlist,
    isPortfolio: meta.isPortfolio,
    sparkline,
    sparklineChange: sparklineChange(sparkline),
  };
}

async function writeJson(fileName: string, data: unknown): Promise<void> {
  const dest = path.join(OUT_DIR, fileName);
  await fs.writeFile(dest, JSON.stringify(data), "utf8");
  const stat = await fs.stat(dest);
  console.log(`  wrote ${fileName} (${(stat.size / 1024).toFixed(1)} KB)`);
}

async function fileExists(fileName: string): Promise<boolean> {
  try {
    await fs.access(path.join(OUT_DIR, fileName));
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  console.log("Generating static snapshots in public/static-data/ ...");

  const [universeView, store] = await Promise.all([getUniverseView(), readStore()]);
  const todayYmd = getMarketDateYmd();

  // 1. Screener / Ranked Universe
  if (universeView.stocks.length > 0) {
    await writeJson("screener.json", {
      stocks: universeView.stocks,
      screens: [],
      warming: false,
      universe: universeView.stocks.length,
      target: UNIVERSE.length,
      updatedAt: universeView.updatedAt,
      snapshotFile: universeView.fileName,
    });
  } else if (!(await fileExists("screener.json"))) {
    await writeJson("screener.json", {
      stocks: [],
      screens: [],
      warming: false,
      universe: 0,
      target: UNIVERSE.length,
      updatedAt: new Date().toISOString(),
      snapshotFile: null,
    });
  } else {
    console.log("  kept existing screener.json (no local data/universe snapshot in CI)");
  }

  // 2. Market Homepage
  try {
    const market = await getMarketPayload();
    const hasHeatmap = market.universeReady && market.heatmap.sectors.length > 0;
    if (hasHeatmap || !(await fileExists("market.json"))) {
      await writeJson("market.json", market);
    } else {
      console.log("  kept existing market.json (live build had empty universe heatmap)");
    }
  } catch (err) {
    console.warn("  market.json generation failed (keeping existing if present):", err);
  }

  // 3. Earnings
  try {
    const watchlistSymbols = new Set(
      store.watchlists.flatMap((w) => w.symbols.map(normalizeSymbol)).filter(Boolean),
    );
    const portfolioSymbols = new Set(
      store.portfolios
        .flatMap((p) => p.holdings.map((h) => normalizeSymbol(h.symbol)))
        .filter(Boolean),
    );
    const withEarnings = universeView.stocks
      .filter((s) => s.earningsDate && typeof s.earningsDate === "string")
      .map((s) => {
        const dateYmd = getMarketDateYmd(new Date(s.earningsDate!));
        const daysUntil = getDaysUntil(dateYmd, todayYmd);
        return {
          ...s,
          dateYmd,
          daysUntil,
          isWatchlist: watchlistSymbols.has(s.symbol),
          isPortfolio: portfolioSymbols.has(s.symbol),
        };
      });

    let thisWeekCount = 0;
    let myStocksCount = 0;
    for (const item of withEarnings) {
      if (item.daysUntil >= 0 && item.daysUntil <= 7) thisWeekCount++;
      if ((item.isWatchlist || item.isPortfolio) && item.daysUntil >= 0) myStocksCount++;
    }

    const upcomingAll = withEarnings
      .filter((item) => item.daysUntil >= 0)
      .sort((a, b) => (a.earningsDate || "").localeCompare(b.earningsDate || ""));

    const nextUpcoming = upcomingAll[0]
      ? {
          symbol: upcomingAll[0].symbol,
          name: upcomingAll[0].name,
          date: upcomingAll[0].earningsDate!,
          dateYmd: upcomingAll[0].dateYmd,
          daysUntil: upcomingAll[0].daysUntil,
        }
      : null;

    const relevantAll = upcomingAll.filter(
      (item) => item.daysUntil <= 7 || item.isWatchlist || item.isPortfolio,
    );

    const topSymbols = relevantAll.slice(0, 25).map((r) => r.symbol);
    const sparklinesMap = topSymbols.length
      ? await loadSparklines(topSymbols).catch(() => new Map<string, number[]>())
      : new Map<string, number[]>();

    const toRow = (s: (typeof relevantAll)[number]) =>
      attachSparkline(
        {
          symbol: s.symbol,
          name: s.name,
          date: s.earningsDate!,
          dateYmd: s.dateYmd,
          call: s.earningsCall ?? parseEarningsCall(s.earningsDate),
          daysUntil: s.daysUntil,
          price: s.price,
          changePercent: s.changePercent,
          quant: s.quant ? { rating: s.quant.rating, score: s.quant.score } : null,
          wallStreet: s.wallStreet,
          pe: s.pe,
          dividendYield: s.dividendYield,
          isWatchlist: s.isWatchlist,
          isPortfolio: s.isPortfolio,
        },
        sparklinesMap,
      );

    if (relevantAll.length > 0 || !(await fileExists("earnings.json"))) {
      const allRows = relevantAll.map(toRow);
      const thisWeekRows = allRows.filter((r) => r.daysUntil >= 0 && r.daysUntil <= 7);
      await writeJson("earnings.json", {
        earnings: thisWeekRows,
        allEarnings: allRows,
        today: todayYmd,
        updatedAt: universeView.updatedAt,
        nextUpcoming,
        counts: {
          thisWeek: thisWeekCount,
          myStocks: myStocksCount,
        },
      });
    }
  } catch (err) {
    console.warn("  earnings.json generation failed:", err);
  }

  // 4. News
  try {
    const news = await fetchSectorNews(false);
    if (Object.keys(news.sectors || {}).length > 0 || !(await fileExists("news.json"))) {
      await writeJson("news.json", news);
    }
  } catch (err) {
    console.warn("  news.json generation failed:", err);
  }

  // 5. Strategy Screener (synchronously evaluates all cached 1y charts)
  try {
    if (universeView.stocks.length > 0) {
      const watchlistSymbols = new Set(
        store.watchlists.flatMap((w) => w.symbols.map(normalizeSymbol)).filter(Boolean),
      );
      const portfolioSymbols = new Set(
        store.portfolios
          .flatMap((p) => p.holdings.map((h) => normalizeSymbol(h.symbol)))
          .filter(Boolean),
      );
      const stockMap = new Map<string, RankedStock>(
        universeView.stocks.map((s) => [normalizeSymbol(s.symbol), s]),
      );

      const poolMetas: Array<{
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
      }> = [];
      const seen = new Set<string>();

      for (const etf of LIQUID_ETFS) {
        const sym = normalizeSymbol(etf.symbol);
        seen.add(sym);
        const m = stockMap.get(sym);
        poolMetas.push({
          symbol: sym,
          name: m?.name || etf.name,
          sector: "ETF",
          quoteType: "ETF",
          marketCap: m?.marketCap ?? null,
          avgVolume: m?.avgVolume ?? null,
          changePercent: m?.changePercent ?? null,
          earningsDate: null,
          quantRating: m?.quant?.rating ?? null,
          wallStreet: m?.wallStreet ?? null,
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

      const [spyPoints, qqqPoints] = await Promise.all([
        readCacheStaleOk<ChartPoint[]>("chart:SPY:1y").then((c) =>
          c.value?.length ? c.value : getChart("SPY", "1y").catch(() => [] as ChartPoint[]),
        ),
        readCacheStaleOk<ChartPoint[]>("chart:QQQ:1y").then((c) =>
          c.value?.length ? c.value : getChart("QQQ", "1y").catch(() => [] as ChartPoint[]),
        ),
      ]);
      const regimes = [
        evaluateRegime("SPY", "S&P 500 ETF", spyPoints),
        evaluateRegime("QQQ", "Nasdaq 100 ETF", qqqPoints),
      ].filter((r): r is RegimeStatus => Boolean(r));

      let scannedCount = 0;
      const candidates: StrategyCandidate[] = [];
      await Promise.all(
        poolMetas.map(async (meta) => {
          const cached = await readCacheStaleOk<ChartPoint[]>(`chart:${meta.symbol}:1y`);
          if (cached.value && cached.value.length >= 55) {
            scannedCount += 1;
            const evaluated = evaluateStrategyChart(meta, cached.value, todayYmd);
            if (evaluated) candidates.push(evaluated);
          }
        }),
      );
      candidates.sort((a, b) => b.setupScore - a.setupScore);

      if (candidates.length > 0 || !(await fileExists("strategy.json"))) {
        await writeJson("strategy.json", {
          candidates,
          regimes,
          scanning: false,
          scannedCount,
          totalPoolCount: poolMetas.length,
          currentSymbol: null,
          today: todayYmd,
          updatedAt: universeView.updatedAt,
        });
      }
    } else if (!(await fileExists("strategy.json"))) {
      await writeJson("strategy.json", {
        candidates: [],
        regimes: [],
        scanning: false,
        scannedCount: 0,
        totalPoolCount: 0,
        currentSymbol: null,
        today: todayYmd,
        updatedAt: null,
      });
    }
  } catch (err) {
    console.warn("  strategy.json generation failed:", err);
  }

  // 6. Bond ETFs & Treasuries
  try {
    const [quotes, sparklines] = await Promise.all([
      getQuotes([...BOND_ETF_SYMBOLS, ...TREASURY_SYMBOLS]),
      loadSparklines(BOND_ETF_SYMBOLS),
    ]);
    const quoteMap = new Map(quotes.map((q) => [normalizeSymbol(q.symbol), q]));
    const etfs: Record<string, unknown> = {};
    for (const sym of BOND_ETF_SYMBOLS) {
      const q = quoteMap.get(sym);
      const live = q ? liveQuoteFields(q as QuoteLike) : null;
      const sparkline = sparklineForRow(sparklines.get(sym), live?.price);
      etfs[sym] = {
        symbol: sym,
        price: live?.price ?? null,
        changePercent: live?.changePercent ?? null,
        sparkline,
        sparklineChange: sparklineChange(sparkline),
      };
    }
    const treasuries = TREASURY_SYMBOLS.map((sym) => {
      const q = quoteMap.get(sym);
      const live = q ? liveQuoteFields(q as QuoteLike) : null;
      return {
        symbol: sym,
        label: TREASURY_LABELS[sym] ?? sym,
        yieldPct: live?.price ?? null,
        changePercent: live?.changePercent ?? null,
      };
    });
    await writeJson("bond-etf.json", {
      etfs,
      treasuries,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("  bond-etf.json generation failed:", err);
  }

  console.log("Static snapshot generation complete.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Static data generation error:", err);
    process.exit(1);
  });
