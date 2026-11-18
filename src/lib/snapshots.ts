import type { QuoteSummaryResult } from "yahoo-finance2/modules/quoteSummary";
import { buildAnalystReport } from "./analyst";
import { readCacheStaleOk, writeCache } from "./cache";
import {
  asChangeRatio,
  asDate,
  asNumber,
  normalizeSymbol,
  wallStreetFromMean,
} from "./format";
import { computeDividendGrades, computeQuant } from "./quant";
import { overlayLiveQuotes } from "./live-quotes";
import { sectorFor, UNIVERSE, universeSymbols } from "./universe";
import type {
  CompanyOfficerRow,
  EarningsPrint,
  FinancialRow,
  InsiderTradeRow,
  RankedStock,
  StockSnapshot,
} from "./types";
import { getFinancials, getQuoteSummary } from "./yahoo";
import { saveUniverseSnapshot, readLatestUniverseSnapshot } from "./universe-store";

const UNIVERSE_TTL = 90 * 60 * 1000;
const UNIVERSE_CACHE_KEY = "universe:ranked";

let universeInflight: Promise<{
  stocks: RankedStock[];
  updatedAt: string | null;
  refreshing: boolean;
}> | null = null;

function firstTrend(summary: QuoteSummaryResult) {
  const trend = summary.earningsTrend?.trend ?? [];
  return (
    trend.find((item) => item.period === "0y") ??
    trend.find((item) => item.period === "+1y") ??
    trend[0]
  );
}

function firstEarningsDate(summary: QuoteSummaryResult): string | null {
  const dates = summary.calendarEvents?.earnings?.earningsDate;
  if (!dates?.length) return null;
  const now = new Date();
  const upcoming = dates.find((d) => d && new Date(d) >= now);
  return asDate(upcoming ?? dates[0]);
}

export function parseEarningsCall(dateStr: string | null | undefined): "AMC" | "BMO" | null {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return null;
  const utcHours = date.getUTCHours();
  const utcMinutes = date.getUTCMinutes();
  const totalUtcMinutes = utcHours * 60 + utcMinutes;
  if (totalUtcMinutes === 0) return null;
  if (totalUtcMinutes >= 540 && totalUtcMinutes < 960) {
    return "BMO";
  }
  if (totalUtcMinutes >= 960 || totalUtcMinutes < 300) {
    return "AMC";
  }
  return null;
}

export function snapshotFromSummary(
  symbol: string,
  summary: QuoteSummaryResult,
): StockSnapshot {
  const price = summary.price;
  const detail = summary.summaryDetail;
  const stats = summary.defaultKeyStatistics;
  const financials = summary.financialData;
  const profile = summary.assetProfile ?? summary.summaryProfile;
  const trend = firstTrend(summary);
  const marketCap = asNumber(price?.marketCap) ?? asNumber(detail?.marketCap);
  const revenue = asNumber(financials?.totalRevenue);
  const trailingPe = asNumber(detail?.trailingPE) ?? asNumber(stats?.trailingPE);
  const forwardPe =
    asNumber(detail?.forwardPE) ?? asNumber(stats?.forwardPE) ?? asNumber(price?.forwardPE);
  const dividendYield =
    asNumber(detail?.dividendYield) ??
    asNumber(detail?.trailingAnnualDividendYield) ??
    asNumber(detail?.yield);
  const earningsDate = firstEarningsDate(summary);

  return {
    symbol: normalizeSymbol(symbol),
    name:
      price?.longName ||
      price?.shortName ||
      summary.quoteType?.longName ||
      symbol.toUpperCase(),
    sector: profile?.sector || sectorFor(symbol),
    industry: profile?.industry || "—",
    quoteType: price?.quoteType || summary.quoteType?.quoteType || "EQUITY",
    price: asNumber(price?.regularMarketPrice) ?? asNumber(financials?.currentPrice),
    change: asNumber(price?.regularMarketChange),
    changePercent: asChangeRatio({
      percent: asNumber(price?.regularMarketChangePercent),
      change: asNumber(price?.regularMarketChange),
      price: asNumber(price?.regularMarketPrice) ?? asNumber(financials?.currentPrice),
      previousClose:
        asNumber(price?.regularMarketPreviousClose) ?? asNumber(detail?.previousClose),
    }),
    marketCap,
    volume: asNumber(price?.regularMarketVolume) ?? asNumber(detail?.volume),
    avgVolume: asNumber(detail?.averageVolume) ?? asNumber(price?.averageDailyVolume3Month),
    beta: asNumber(detail?.beta) ?? asNumber(stats?.beta),
    pe: trailingPe,
    forwardPe,
    pb: asNumber(detail?.priceToBook) ?? asNumber(stats?.priceToBook),
    ps:
      asNumber(detail?.priceToSalesTrailing12Months) ??
      (marketCap && revenue ? marketCap / revenue : null),
    peg: asNumber(stats?.pegRatio),
    evEbitda: asNumber(stats?.enterpriseToEbitda),
    evRevenue: asNumber(stats?.enterpriseToRevenue),
    dividendYield,
    dividendRate:
      asNumber(detail?.dividendRate) ?? asNumber(detail?.trailingAnnualDividendRate),
    payoutRatio: asNumber(detail?.payoutRatio) ?? asNumber(stats?.payoutRatio),
    revenueGrowth: asNumber(financials?.revenueGrowth),
    earningsGrowth: asNumber(financials?.earningsGrowth),
    earningsQuarterlyGrowth: asNumber(stats?.earningsQuarterlyGrowth),
    revenue,
    grossMargin: asNumber(financials?.grossMargins),
    operatingMargin: asNumber(financials?.operatingMargins),
    profitMargin: asNumber(financials?.profitMargins) ?? asNumber(detail?.profitMargins),
    ebitdaMargin: asNumber(financials?.ebitdaMargins),
    roe: asNumber(financials?.returnOnEquity),
    roa: asNumber(financials?.returnOnAssets),
    freeCashflow: asNumber(financials?.freeCashflow),
    operatingCashflow: asNumber(financials?.operatingCashflow),
    debtToEquity: asNumber(financials?.debtToEquity),
    currentRatio: asNumber(financials?.currentRatio),
    quickRatio: asNumber(financials?.quickRatio),
    recommendationMean: asNumber(financials?.recommendationMean),
    recommendationKey: financials?.recommendationKey ?? null,
    targetMeanPrice: asNumber(financials?.targetMeanPrice),
    targetHighPrice: asNumber(financials?.targetHighPrice),
    targetLowPrice: asNumber(financials?.targetLowPrice),
    numberOfAnalysts: asNumber(financials?.numberOfAnalystOpinions),
    epsCurrent: asNumber(trend?.epsTrend?.current),
    eps7d: asNumber(trend?.epsTrend?.["7daysAgo"]),
    eps30d: asNumber(trend?.epsTrend?.["30daysAgo"]),
    eps90d: asNumber(trend?.epsTrend?.["90daysAgo"]),
    epsRevisionsUp30d: asNumber(trend?.epsRevisions?.upLast30days),
    epsRevisionsDown30d: asNumber(trend?.epsRevisions?.downLast30days),
    weekChange: asNumber(stats?.["52WeekChange"]),
    weekChangeVsSpx:
      asNumber(stats?.["52WeekChange"]) != null && asNumber(stats?.SandP52WeekChange) != null
        ? Number(stats?.["52WeekChange"]) - Number(stats?.SandP52WeekChange)
        : null,
    fiftyDayAverage: asNumber(detail?.fiftyDayAverage) ?? asNumber(price?.fiftyDayAverage),
    twoHundredDayAverage:
      asNumber(detail?.twoHundredDayAverage) ?? asNumber(price?.twoHundredDayAverage),
    fiftyTwoWeekHigh: asNumber(detail?.fiftyTwoWeekHigh) ?? asNumber(price?.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: asNumber(detail?.fiftyTwoWeekLow) ?? asNumber(price?.fiftyTwoWeekLow),
    shortPercentOfFloat: asNumber(stats?.shortPercentOfFloat),
    sharesOutstanding: asNumber(stats?.sharesOutstanding),
    enterpriseValue: asNumber(stats?.enterpriseValue),
    trailingEps: asNumber(stats?.trailingEps),
    forwardEps: asNumber(stats?.forwardEps),
    exDividendDate: asDate(detail?.exDividendDate),
    earningsDate,
    earningsCall: parseEarningsCall(earningsDate),
    summary: profile?.longBusinessSummary ?? null,
    website: profile?.website ?? null,
    country: profile?.country ?? null,
    employees: asNumber(profile?.fullTimeEmployees),
    previousClose:
      asNumber(price?.regularMarketPreviousClose) ?? asNumber(detail?.previousClose),
    bookValue: asNumber(stats?.bookValue),
    floatShares: asNumber(stats?.floatShares),
    shortRatio: asNumber(stats?.shortRatio),
    sharesShort: asNumber(stats?.sharesShort),
    insiderPercent: asNumber(stats?.heldPercentInsiders),
    institutionPercent: asNumber(stats?.heldPercentInstitutions),
    totalCash: asNumber(financials?.totalCash),
    totalCashPerShare: asNumber(financials?.totalCashPerShare),
    ebitda: asNumber(financials?.ebitda),
    netIncome: asNumber(stats?.netIncomeToCommon),
    totalDebt: asNumber(financials?.totalDebt),
    exchange: summary.quoteType?.exchange ?? price?.exchange ?? null,
    ipoDate: asDate(summary.quoteType?.firstTradeDateEpochUtc),
    updatedAt: new Date().toISOString(),
  };
}

export function rankSnapshots(snapshots: StockSnapshot[]): RankedStock[] {
  return snapshots
    .filter((item) => item.quoteType === "EQUITY" || item.quoteType === "ETF" || !item.quoteType)
    .map((snapshot) => {
      const quant = computeQuant(snapshot, snapshots);
      const upside =
        snapshot.price && snapshot.targetMeanPrice
          ? snapshot.targetMeanPrice / snapshot.price - 1
          : null;
      return {
        ...snapshot,
        quant,
        dividends: computeDividendGrades(snapshot, snapshots),
        wallStreet: wallStreetFromMean(snapshot.recommendationMean),
        upside,
      };
    })
    .sort((a, b) => b.quant.score - a.quant.score);
}

export async function loadSnapshot(symbol: string, force = false): Promise<StockSnapshot | null> {
  try {
    const summary = await getQuoteSummary(symbol, force);
    return snapshotFromSummary(symbol, summary);
  } catch (error) {
    console.error(`Snapshot failed for ${symbol}:`, error);
    return null;
  }
}

export async function getRankedUniverse(force = false): Promise<{
  stocks: RankedStock[];
  updatedAt: string | null;
  refreshing: boolean;
}> {
  const cached = await readCacheStaleOk<{ stocks: RankedStock[]; updatedAt: string }>(
    UNIVERSE_CACHE_KEY,
  );
  const target = universeSymbols().length;
  const cachedStocks = cached.value?.stocks ?? [];
  const complete = cachedStocks.length >= target;

  if (cached.value && !cached.stale && complete && !force) {
    return { stocks: cachedStocks, updatedAt: cached.value.updatedAt, refreshing: false };
  }

  if (universeInflight) {
    if (!force) {
      return {
        stocks: cachedStocks,
        updatedAt: cached.value?.updatedAt ?? null,
        refreshing: true,
      };
    }
    return universeInflight;
  }

  universeInflight = (async () => {
    const symbols = universeSymbols();
    const wanted = new Set(symbols);
    const previous = new Map(
      cachedStocks.filter((item) => wanted.has(item.symbol)).map((item) => [item.symbol, item]),
    );
    const snapshots = new Map<string, StockSnapshot>(previous);
    const concurrency = 8;

    async function persistPartial() {
      if (!snapshots.size) return;
      const stocks = rankSnapshots([...snapshots.values()]);
      const payload = { stocks, updatedAt: new Date().toISOString() };
      await writeCache(UNIVERSE_CACHE_KEY, payload, UNIVERSE_TTL);
    }

    if (snapshots.size) {
      await persistPartial();
    }

    for (let i = 0; i < symbols.length; i += concurrency) {
      const batch = symbols.slice(i, i + concurrency);
      const rows = await Promise.all(batch.map((symbol) => loadSnapshot(symbol, true)));
      batch.forEach((symbol, index) => {
        const row = rows[index];
        if (row) snapshots.set(symbol, row);
      });
      if ((i / concurrency) % 4 === 0 || i + concurrency >= symbols.length) {
        await persistPartial();
      }
    }

    if (!snapshots.size && cached.value) {
      console.warn("Universe live refresh returned no rows; using last ranked list.");
      return { stocks: cached.value.stocks, updatedAt: cached.value.updatedAt, refreshing: false };
    }

    const stocks = rankSnapshots([...snapshots.values()]);
    const payload = { stocks, updatedAt: new Date().toISOString() };
    await writeCache(UNIVERSE_CACHE_KEY, payload, UNIVERSE_TTL);
    await saveUniverseSnapshot(stocks, payload.updatedAt);
    return { ...payload, refreshing: false };
  })().finally(() => {
    universeInflight = null;
  });

  if (!force) {
    return {
      stocks: cachedStocks,
      updatedAt: cached.value?.updatedAt ?? null,
      refreshing: true,
    };
  }
  return universeInflight;
}

export function isUniverseRefreshing(): boolean {
  return universeInflight != null;
}

export function kickUniverseRefresh(force = false): void {
  if (universeInflight) return;
  void getRankedUniverse(force).catch((error) => {
    console.error("Background universe refresh failed:", error);
  });
}

export async function getUniverseView(): Promise<{
  stocks: RankedStock[];
  updatedAt: string | null;
  fileName: string | null;
}> {
  const snapshot = await readLatestUniverseSnapshot();
  if (snapshot?.stocks.length) {
    return {
      stocks: snapshot.stocks,
      updatedAt: snapshot.updatedAt,
      fileName: snapshot.fileName,
    };
  }
  const cached = await readCacheStaleOk<{ stocks: RankedStock[]; updatedAt: string }>(
    UNIVERSE_CACHE_KEY,
  );
  return {
    stocks: cached.value?.stocks ?? [],
    updatedAt: cached.value?.updatedAt ?? null,
    fileName: null,
  };
}

export async function getCachedUniverse(): Promise<RankedStock[]> {
  const view = await getUniverseView();
  return view.stocks;
}

export async function analyzeSymbol(symbol: string, force = true) {
  const ticker = normalizeSymbol(symbol);
  const [summary, universeView] = await Promise.all([
    getQuoteSummary(ticker, force),
    getUniverseView(),
  ]);

  const snapshot = snapshotFromSummary(ticker, summary);
  const sectorSymbols = UNIVERSE.filter(
    (item) => item.sector === snapshot.sector && item.symbol !== ticker,
  )
    .map((item) => item.symbol)
    .slice(0, 10);

  const livePeers = (
    await Promise.all(sectorSymbols.map((item) => loadSnapshot(item, force)))
  ).filter((item): item is StockSnapshot => Boolean(item));

  let peers: StockSnapshot[] = livePeers;
  if (peers.length < 6) {
    const cachedPeers = universeView.stocks.filter(
      (item) => item.sector === snapshot.sector && item.symbol !== ticker,
    );
    const seen = new Set(peers.map((item) => item.symbol));
    cachedPeers.forEach((item) => {
      if (!seen.has(item.symbol)) {
        peers.push(item);
        seen.add(item.symbol);
      }
    });
  }

  if (!peers.find((item) => item.symbol === ticker)) {
    peers = [...peers, snapshot];
  } else {
    peers = peers.map((item) => (item.symbol === ticker ? snapshot : item));
  }

  const rankedUniverse = rankSnapshots(peers);
  const ranked = rankedUniverse.find((item) => item.symbol === ticker);
  if (!ranked) {
    throw new Error(`Unable to rank ${ticker}`);
  }

  const sectorPeers = rankedUniverse
    .filter((item) => item.sector === ranked.sector)
    .slice(0, 8);
  const earningsHistory: EarningsPrint[] = (summary.earningsHistory?.history ?? []).map(
    (row) => ({
      period: row.period,
      quarter: asDate(row.quarter),
      actual: asNumber(row.epsActual),
      estimate: asNumber(row.epsEstimate),
      surprisePercent: asNumber(row.surprisePercent),
    }),
  );

  const recommendationTrend = (summary.recommendationTrend?.trend ?? []).map((row) => ({
    period: row.period,
    strongBuy: asNumber(row.strongBuy) ?? 0,
    buy: asNumber(row.buy) ?? 0,
    hold: asNumber(row.hold) ?? 0,
    sell: asNumber(row.sell) ?? 0,
    strongSell: asNumber(row.strongSell) ?? 0,
  }));

  const upgrades = (summary.upgradeDowngradeHistory?.history ?? [])
    .slice(0, 12)
    .map((row) => ({
      date: asDate(row.epochGradeDate),
      firm: row.firm ?? "Unknown",
      from: row.fromGrade ?? null,
      to: row.toGrade ?? null,
      action: row.action ?? null,
    }));

  const officers: CompanyOfficerRow[] = (summary.assetProfile?.companyOfficers ?? [])
    .filter((row) => row.name && row.title)
    .slice(0, 8)
    .map((row) => ({
      name: row.name,
      title: row.title,
    }));

  const insiders: InsiderTradeRow[] = (summary.insiderTransactions?.transactions ?? [])
    .slice(0, 16)
    .map((row) => ({
      date: asDate(row.startDate),
      name: row.filerName ?? "Unknown",
      relation: String(row.filerRelation ?? ""),
      text: row.transactionText ?? "",
      shares: asNumber(row.shares),
      value: asNumber(row.value),
    }));

  const uniquePeers = sectorPeers.filter((item) => item.symbol !== ranked.symbol);
  const liveRows = await overlayLiveQuotes([ranked, ...uniquePeers]);
  const stock = liveRows[0] ?? ranked;
  const pricedPeers = liveRows.slice(1);

  return {
    stock,
    peers: pricedPeers,
    report: buildAnalystReport(stock, pricedPeers),
    earningsHistory,
    recommendationTrend,
    upgrades,
    officers,
    insiders,
    earningsTrend: (summary.earningsTrend?.trend ?? []).map((row) => ({
      period: row.period,
      growth: asNumber(row.growth),
      epsAvg: asNumber(row.earningsEstimate?.avg),
      epsLow: asNumber(row.earningsEstimate?.low),
      epsHigh: asNumber(row.earningsEstimate?.high),
      revenueAvg: asNumber(row.revenueEstimate?.avg),
      revenueGrowth: asNumber(row.revenueEstimate?.growth),
      numberOfAnalysts: asNumber(row.earningsEstimate?.numberOfAnalysts),
    })),
  };
}

export async function loadFinancialRows(symbol: string): Promise<FinancialRow[]> {
  const rows = await getFinancials(symbol);
  return (rows as Array<Record<string, unknown>>)
    .map((row) => {
      const dateValue = row.date instanceof Date ? row.date : new Date(String(row.date ?? ""));
      return {
        date: Number.isNaN(dateValue.getTime()) ? String(row.date ?? "") : dateValue.toISOString(),
        revenue:
          asNumber(row.annualTotalRevenue) ??
          asNumber(row.totalRevenue) ??
          asNumber(row.annualOperatingRevenue),
        grossProfit: asNumber(row.annualGrossProfit) ?? asNumber(row.grossProfit),
        operatingIncome:
          asNumber(row.annualOperatingIncome) ?? asNumber(row.operatingIncome),
        netIncome: asNumber(row.annualNetIncome) ?? asNumber(row.netIncome),
        eps:
          asNumber(row.annualDilutedEPS) ??
          asNumber(row.annualBasicEPS) ??
          asNumber(row.dilutedEPS),
        operatingCashFlow:
          asNumber(row.annualOperatingCashFlow) ?? asNumber(row.operatingCashFlow),
        freeCashFlow: asNumber(row.annualFreeCashFlow) ?? asNumber(row.freeCashFlow),
        totalAssets: asNumber(row.annualTotalAssets) ?? asNumber(row.totalAssets),
        totalDebt:
          asNumber(row.annualTotalDebt) ??
          asNumber(row.totalDebt) ??
          asNumber(row.annualLongTermDebt),
        cash:
          asNumber(row.annualCashAndCashEquivalents) ??
          asNumber(row.cashAndCashEquivalents),
        shares:
          asNumber(row.annualOrdinarySharesNumber) ??
          asNumber(row.ordinarySharesNumber),
      } satisfies FinancialRow;
    })
    .filter((row) => row.revenue != null || row.netIncome != null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function matchesFilters(
  stock: RankedStock,
  filters: {
    query?: string;
    sectors?: string[];
    minMarketCap?: number | null;
    maxMarketCap?: number | null;
    ratings?: string[];
    minDividendYield?: number | null;
    maxPe?: number | null;
    minGrade?: Partial<Record<string, string>>;
  },
): boolean {
  if (filters.query) {
    const q = filters.query.toLowerCase();
    const hay = `${stock.symbol} ${stock.name}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (filters.sectors?.length && !filters.sectors.includes(stock.sector)) return false;
  if (filters.minMarketCap != null && (stock.marketCap ?? 0) < filters.minMarketCap) {
    return false;
  }
  if (filters.maxMarketCap != null && (stock.marketCap ?? Infinity) > filters.maxMarketCap) {
    return false;
  }
  if (filters.ratings?.length && !filters.ratings.includes(stock.quant.rating)) return false;
  if (
    filters.minDividendYield != null &&
    (stock.dividendYield ?? 0) < filters.minDividendYield
  ) {
    return false;
  }
  if (filters.maxPe != null && stock.pe != null && stock.pe > filters.maxPe) return false;
  if (filters.minGrade) {
    for (const [key, grade] of Object.entries(filters.minGrade)) {
      if (!grade) continue;
      const factor = stock.quant.factors[key as keyof typeof stock.quant.factors];
      if (!factor?.grade) return false;
      const order = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
      if (order.indexOf(factor.grade) > order.indexOf(grade)) return false;
    }
  }
  return true;
}

export { UNIVERSE };
