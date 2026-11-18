import {
  formatCompact,
  formatDate,
  formatMarketCap,
  formatNumber,
  formatPercent,
  formatPrice,
  formatRatio,
} from "./format";
import type {
  ChartPoint,
  EarningsPrint,
  FinancialRow,
  RankedStock,
} from "./types";

export type FinvizTone = "up" | "down" | null;

export interface FinvizCell {
  label: string;
  value: string;
  tone?: FinvizTone;
}

export interface EarningsTrendRow {
  period: string;
  growth: number | null;
  epsAvg: number | null;
  revenueAvg: number | null;
  revenueGrowth?: number | null;
  numberOfAnalysts: number | null;
}

export interface FinvizTechnicals {
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  sma20Pct: number | null;
  sma50Pct: number | null;
  sma200Pct: number | null;
  rsi14: number | null;
  atr14: number | null;
  vol10: number | null;
  vol20: number | null;
  perfWeek: number | null;
  perfMonth: number | null;
  perfQuarter: number | null;
  perfHalf: number | null;
  perfYtd: number | null;
  perfYear: number | null;
  perf3y: number | null;
  perf5y: number | null;
  relVolume: number | null;
}

function sma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  const sum = slice.reduce((total, value) => total + value, 0);
  return sum / period;
}

function pctFromSma(price: number | null, average: number | null): number | null {
  if (price == null || average == null || average === 0) return null;
  return price / average - 1;
}

function rsi14(closes: number[]): number | null {
  const period = 14;
  if (closes.length < period + 1) return null;
  const changes: number[] = [];
  for (let i = 1; i < closes.length; i += 1) {
    changes.push(closes[i] - closes[i - 1]);
  }
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < period; i += 1) {
    const change = changes[i];
    if (change >= 0) avgGain += change;
    else avgLoss -= change;
  }
  avgGain /= period;
  avgLoss /= period;
  for (let i = period; i < changes.length; i += 1) {
    const change = changes[i];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return 100;
  const relativeStrength = avgGain / avgLoss;
  return 100 - 100 / (1 + relativeStrength);
}

function atr14(points: ChartPoint[]): number | null {
  const period = 14;
  if (points.length < period + 1) return null;
  const trueRanges: number[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const high = points[i].high ?? points[i].close;
    const low = points[i].low ?? points[i].close;
    const prevClose = points[i - 1].close;
    trueRanges.push(
      Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose)),
    );
  }
  let atr = trueRanges.slice(0, period).reduce((total, value) => total + value, 0) / period;
  for (let i = period; i < trueRanges.length; i += 1) {
    atr = (atr * (period - 1) + trueRanges[i]) / period;
  }
  return atr;
}

function realizedVol(closes: number[], window: number): number | null {
  if (closes.length < window + 1) return null;
  const returns: number[] = [];
  for (let i = closes.length - window; i < closes.length; i += 1) {
    const prev = closes[i - 1];
    if (!prev) return null;
    returns.push(closes[i] / prev - 1);
  }
  const mean = returns.reduce((total, value) => total + value, 0) / returns.length;
  const variance =
    returns.reduce((total, value) => total + (value - mean) ** 2, 0) / returns.length;
  return Math.sqrt(variance);
}

function returnOverDays(points: ChartPoint[], calendarDays: number): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const spanMs = new Date(last.date).getTime() - new Date(points[0].date).getTime();
  if (spanMs < calendarDays * 86400000 * 0.8) return null;
  const cutoff = new Date(last.date).getTime() - calendarDays * 86400000;
  let past = points[0];
  for (const point of points) {
    if (new Date(point.date).getTime() <= cutoff) past = point;
    else break;
  }
  if (!past.close) return null;
  return last.close / past.close - 1;
}

function ytdReturn(points: ChartPoint[]): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const year = new Date(last.date).getFullYear();
  const start = points.find((point) => new Date(point.date).getFullYear() === year);
  if (!start?.close) return null;
  return last.close / start.close - 1;
}

function cagr(values: Array<number | null | undefined>, years: number): number | null {
  const clean = values.filter((value): value is number => value != null && value > 0);
  if (clean.length < years + 1) return null;
  const start = clean[clean.length - 1 - years];
  const end = clean[clean.length - 1];
  if (!start || !end || start <= 0) return null;
  return Math.pow(end / start, 1 / years) - 1;
}

function pctPlain(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${formatNumber(value * 100, 2)}%`;
}

function tone(value: number | null | undefined): FinvizTone {
  if (value == null || Number.isNaN(value) || value === 0) return null;
  return value > 0 ? "up" : "down";
}

function pair(left: string, right: string): string {
  if (left === "—" && right === "—") return "—";
  return `${left} ${right}`;
}

function ratioLike(value: number | null | undefined): number | null {
  if (value == null || Number.isNaN(value)) return null;
  return Math.abs(value) > 5 ? value / 100 : value;
}

function trendByPeriod(rows: EarningsTrendRow[], period: string): EarningsTrendRow | undefined {
  return rows.find((row) => row.period === period);
}

export function formatExchange(code: string | null | undefined): string {
  if (!code) return "—";
  const map: Record<string, string> = {
    NMS: "NASD",
    NGM: "NASD",
    NCM: "NASD",
    NAS: "NASD",
    NYQ: "NYSE",
    NYE: "NYSE",
    ASE: "AMEX",
    PCX: "NYSE",
    BTS: "BATS",
  };
  return map[code] ?? code;
}

export function capBucket(marketCap: number | null | undefined): string {
  if (marketCap == null || Number.isNaN(marketCap)) return "—";
  if (marketCap >= 200e9) return "Mega";
  if (marketCap >= 10e9) return "Large";
  if (marketCap >= 2e9) return "Mid";
  if (marketCap >= 300e6) return "Small";
  if (marketCap >= 50e6) return "Micro";
  return "Nano";
}

export function rollingSma(values: number[], period: number): Array<number | null> {
  return values.map((_, index) => {
    if (index < period - 1) return null;
    const slice = values.slice(index - period + 1, index + 1);
    return slice.reduce((total, value) => total + value, 0) / period;
  });
}

export function computeTechnicals(
  stock: RankedStock,
  chart: ChartPoint[],
): FinvizTechnicals {
  const closes = chart.map((point) => point.close);
  const price = stock.price ?? closes[closes.length - 1] ?? null;
  const sma20 = sma(closes, 20);
  const sma50 = stock.fiftyDayAverage ?? sma(closes, 50);
  const sma200 = stock.twoHundredDayAverage ?? sma(closes, 200);
  return {
    sma20,
    sma50,
    sma200,
    sma20Pct: pctFromSma(price, sma20),
    sma50Pct: pctFromSma(price, sma50),
    sma200Pct: pctFromSma(price, sma200),
    rsi14: rsi14(closes),
    atr14: atr14(chart),
    vol10: realizedVol(closes, 10),
    vol20: realizedVol(closes, 20),
    perfWeek: returnOverDays(chart, 7),
    perfMonth: returnOverDays(chart, 30),
    perfQuarter: returnOverDays(chart, 91),
    perfHalf: returnOverDays(chart, 182),
    perfYtd: ytdReturn(chart),
    perfYear: returnOverDays(chart, 365),
    perf3y: returnOverDays(chart, 365 * 3),
    perf5y: returnOverDays(chart, 365 * 5),
    relVolume:
      stock.volume != null && stock.avgVolume
        ? stock.volume / stock.avgVolume
        : null,
  };
}

function cell(
  label: string,
  value: string,
  signed?: number | null,
): FinvizCell {
  return { label, value, tone: tone(signed) };
}

export function buildFinvizColumns(input: {
  stock: RankedStock;
  chart: ChartPoint[];
  financials: FinancialRow[];
  earningsTrend: EarningsTrendRow[];
  earningsHistory: EarningsPrint[];
}): FinvizCell[][] {
  const { stock, chart, financials, earningsTrend, earningsHistory } = input;
  const tech = computeTechnicals(stock, chart);
  const cashPerShare =
    stock.totalCashPerShare ??
    (stock.totalCash && stock.sharesOutstanding
      ? stock.totalCash / stock.sharesOutstanding
      : null);
  const priceToCash =
    stock.price != null && cashPerShare ? stock.price / cashPerShare : null;
  const priceToFcf =
    stock.marketCap && stock.freeCashflow ? stock.marketCap / stock.freeCashflow : null;
  const nextYear = trendByPeriod(earningsTrend, "+1y");
  const thisYear = trendByPeriod(earningsTrend, "0y");
  const nextQuarter = trendByPeriod(earningsTrend, "+1q");
  const thisQuarter = trendByPeriod(earningsTrend, "0q");
  const next5y = trendByPeriod(earningsTrend, "+5y");
  const revenues = financials.map((row) => row.revenue);
  const incomes = financials.map((row) => row.netIncome);
  const epsSeries = financials.map((row) => row.eps);
  const lastPrint = earningsHistory.find((row) => row.actual != null) ?? earningsHistory[0];
  const vsHigh =
    stock.price != null && stock.fiftyTwoWeekHigh
      ? stock.price / stock.fiftyTwoWeekHigh - 1
      : null;
  const vsLow =
    stock.price != null && stock.fiftyTwoWeekLow
      ? stock.price / stock.fiftyTwoWeekLow - 1
      : null;
  const debtEquity = ratioLike(stock.debtToEquity);
  const salesCagr3 = cagr(revenues, 3);
  const salesCagr5 = cagr(revenues, 5);
  const epsCagr3 = cagr(epsSeries.length >= 4 ? epsSeries : incomes, 3);
  const epsCagr5 = cagr(epsSeries.length >= 6 ? epsSeries : incomes, 5);

  const col1: FinvizCell[] = [
    cell("Index", "—"),
    cell("Market Cap", formatMarketCap(stock.marketCap)),
    cell("Enterprise Value", formatMarketCap(stock.enterpriseValue)),
    cell("Income", formatMarketCap(stock.netIncome)),
    cell("Sales", formatMarketCap(stock.revenue)),
    cell("Book/sh", formatPrice(stock.bookValue)),
    cell("Cash/sh", formatPrice(cashPerShare)),
    cell("Dividend Est.", "—"),
    cell(
      "Dividend TTM",
      stock.dividendRate != null
        ? `${formatNumber(stock.dividendRate)} (${pctPlain(stock.dividendYield)})`
        : pctPlain(stock.dividendYield),
    ),
    cell("Dividend Ex-Date", formatDate(stock.exDividendDate)),
    cell("Dividend Gr. 3/5Y", "—"),
    cell("Payout", pctPlain(stock.payoutRatio)),
    cell("Employees", formatNumber(stock.employees, 0)),
    cell("IPO", formatDate(stock.ipoDate)),
  ];

  const col2: FinvizCell[] = [
    cell("P/E", formatRatio(stock.pe, "")),
    cell("Forward P/E", formatRatio(stock.forwardPe, "")),
    cell("PEG", formatRatio(stock.peg, "")),
    cell("P/S", formatRatio(stock.ps, "")),
    cell("P/B", formatRatio(stock.pb, "")),
    cell("P/C", formatRatio(priceToCash, "")),
    cell("P/FCF", formatRatio(priceToFcf, "")),
    cell("EV/EBITDA", formatRatio(stock.evEbitda, "")),
    cell("EV/Sales", formatRatio(stock.evRevenue, "")),
    cell("Quick Ratio", formatNumber(stock.quickRatio)),
    cell("Current Ratio", formatNumber(stock.currentRatio)),
    cell("Debt/Eq", formatNumber(debtEquity)),
    cell("LT Debt/Eq", "—"),
    cell("Option/Short", "—"),
  ];

  const col3: FinvizCell[] = [
    cell("EPS (ttm)", formatNumber(stock.trailingEps)),
    cell("EPS next Y", formatNumber(nextYear?.epsAvg ?? stock.forwardEps)),
    cell("EPS next Q", formatNumber(nextQuarter?.epsAvg)),
    cell("EPS this Y", formatPercent(thisYear?.growth), thisYear?.growth),
    cell("EPS next Y", formatPercent(nextYear?.growth), nextYear?.growth),
    cell("EPS next 5Y", formatPercent(next5y?.growth), next5y?.growth),
    cell("EPS past 3/5Y", pair(formatPercent(epsCagr3), formatPercent(epsCagr5))),
    cell("Sales past 3/5Y", pair(formatPercent(salesCagr3), formatPercent(salesCagr5))),
    cell("EPS Y/Y TTM", formatPercent(stock.earningsGrowth), stock.earningsGrowth),
    cell(
      "Sales Y/Y TTM",
      formatPercent(thisYear?.revenueGrowth ?? stock.revenueGrowth),
      thisYear?.revenueGrowth ?? stock.revenueGrowth,
    ),
    cell("EPS Q/Q", formatPercent(stock.earningsQuarterlyGrowth), stock.earningsQuarterlyGrowth),
    cell(
      "Sales Q/Q",
      formatPercent(thisQuarter?.revenueGrowth ?? stock.revenueGrowth),
      thisQuarter?.revenueGrowth ?? stock.revenueGrowth,
    ),
    cell("Earnings", formatDate(stock.earningsDate)),
    cell("EPS Surpr.", formatPercent(lastPrint?.surprisePercent), lastPrint?.surprisePercent),
  ];

  const col4: FinvizCell[] = [
    cell("Insider Own", pctPlain(stock.insiderPercent)),
    cell("Insider Trans", "—"),
    cell("Inst Own", pctPlain(stock.institutionPercent)),
    cell("Inst Trans", "—"),
    cell("ROA", pctPlain(stock.roa)),
    cell("ROE", pctPlain(stock.roe)),
    cell("ROIC", "—"),
    cell("Gross Margin", pctPlain(stock.grossMargin)),
    cell("Oper. Margin", pctPlain(stock.operatingMargin)),
    cell("Profit Margin", pctPlain(stock.profitMargin)),
    cell("SMA20", formatPercent(tech.sma20Pct), tech.sma20Pct),
    cell("SMA50", formatPercent(tech.sma50Pct), tech.sma50Pct),
    cell("SMA200", formatPercent(tech.sma200Pct), tech.sma200Pct),
    cell("Updated", formatDate(stock.updatedAt)),
  ];

  const col5: FinvizCell[] = [
    cell("Shs Outstand", formatCompact(stock.sharesOutstanding)),
    cell("Shs Float", formatCompact(stock.floatShares)),
    cell("Short Float", pctPlain(stock.shortPercentOfFloat)),
    cell("Short Ratio", formatNumber(stock.shortRatio)),
    cell("Short Interest", formatCompact(stock.sharesShort)),
    cell(
      "52W High",
      pair(formatPrice(stock.fiftyTwoWeekHigh), formatPercent(vsHigh)),
      vsHigh,
    ),
    cell(
      "52W Low",
      pair(formatPrice(stock.fiftyTwoWeekLow), formatPercent(vsLow)),
      vsLow,
    ),
    cell("Volatility", pair(pctPlain(tech.vol10), pctPlain(tech.vol20))),
    cell("ATR (14)", formatNumber(tech.atr14)),
    cell("RSI (14)", formatNumber(tech.rsi14)),
    cell("Beta", formatNumber(stock.beta)),
    cell("Rel Volume", formatNumber(tech.relVolume)),
    cell("Avg Volume", formatCompact(stock.avgVolume)),
    cell("Volume", formatCompact(stock.volume)),
  ];

  const col6: FinvizCell[] = [
    cell("Perf Week", formatPercent(tech.perfWeek), tech.perfWeek),
    cell("Perf Month", formatPercent(tech.perfMonth), tech.perfMonth),
    cell("Perf Quarter", formatPercent(tech.perfQuarter), tech.perfQuarter),
    cell("Perf Half Y", formatPercent(tech.perfHalf), tech.perfHalf),
    cell("Perf YTD", formatPercent(tech.perfYtd), tech.perfYtd),
    cell("Perf Year", formatPercent(tech.perfYear), tech.perfYear),
    cell("Perf 3Y", formatPercent(tech.perf3y), tech.perf3y),
    cell("Perf 5Y", formatPercent(tech.perf5y), tech.perf5y),
    cell("Perf 10Y", "—"),
    cell("Recom", formatNumber(stock.recommendationMean)),
    cell("Target Price", formatPrice(stock.targetMeanPrice)),
    cell("Prev Close", formatPrice(stock.previousClose)),
    cell("Price", formatPrice(stock.price)),
    cell("Change %", formatPercent(stock.changePercent), stock.changePercent),
  ];

  return [col1, col2, col3, col4, col5, col6];
}

export function ratingActionLabel(action: string | null | undefined): string {
  if (!action) return "—";
  const key = action.toLowerCase();
  if (key === "up" || key.includes("upgrade")) return "Upgrade";
  if (key === "down" || key.includes("downgrade")) return "Downgrade";
  if (key === "init" || key.includes("init")) return "Initiated";
  if (key === "reit" || key.includes("reit")) return "Reiterated";
  if (key === "main" || key.includes("main")) return "Maintains";
  return action;
}

export function ratingActionTone(action: string | null | undefined): FinvizTone {
  const label = ratingActionLabel(action);
  if (label === "Upgrade") return "up";
  if (label === "Downgrade") return "down";
  return null;
}
