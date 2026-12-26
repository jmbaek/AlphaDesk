export type QuantRating =
  | "Strong Buy"
  | "Buy"
  | "Hold"
  | "Sell"
  | "Strong Sell";

export type LetterGrade =
  | "A+"
  | "A"
  | "A-"
  | "B+"
  | "B"
  | "B-"
  | "C+"
  | "C"
  | "C-"
  | "D+"
  | "D"
  | "D-"
  | "F";

export type FactorKey =
  | "value"
  | "growth"
  | "profitability"
  | "momentum"
  | "epsRevisions";

export interface FactorScore {
  key: FactorKey;
  label: string;
  grade: LetterGrade | null;
  score: number | null;
  percentile: number | null;
  metrics: FactorMetric[];
}

export interface FactorMetric {
  label: string;
  value: number | null;
  display: string;
  higherIsBetter: boolean;
  peerMedian: number | null;
}

export interface QuantResult {
  rating: QuantRating;
  score: number;
  factors: Record<FactorKey, FactorScore>;
  peerCount: number;
  sector: string;
}

export interface DividendGrades {
  yieldGrade: LetterGrade | null;
  safetyGrade: LetterGrade | null;
  growthGrade: LetterGrade | null;
  consistencyGrade: LetterGrade | null;
  yield: number | null;
  payoutRatio: number | null;
  yearsPaid: number | null;
}

export interface StockSnapshot {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  quoteType: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  marketCap: number | null;
  volume: number | null;
  avgVolume: number | null;
  beta: number | null;
  pe: number | null;
  forwardPe: number | null;
  pb: number | null;
  ps: number | null;
  peg: number | null;
  evEbitda: number | null;
  evRevenue: number | null;
  dividendYield: number | null;
  dividendRate: number | null;
  payoutRatio: number | null;
  revenueGrowth: number | null;
  earningsGrowth: number | null;
  earningsQuarterlyGrowth: number | null;
  revenue: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  profitMargin: number | null;
  ebitdaMargin: number | null;
  roe: number | null;
  roa: number | null;
  freeCashflow: number | null;
  operatingCashflow: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  quickRatio: number | null;
  recommendationMean: number | null;
  recommendationKey: string | null;
  targetMeanPrice: number | null;
  targetHighPrice: number | null;
  targetLowPrice: number | null;
  numberOfAnalysts: number | null;
  epsCurrent: number | null;
  eps7d: number | null;
  eps30d: number | null;
  eps90d: number | null;
  epsRevisionsUp30d: number | null;
  epsRevisionsDown30d: number | null;
  weekChange: number | null;
  weekChangeVsSpx: number | null;
  fiftyDayAverage: number | null;
  twoHundredDayAverage: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  shortPercentOfFloat: number | null;
  sharesOutstanding: number | null;
  enterpriseValue: number | null;
  trailingEps: number | null;
  forwardEps: number | null;
  exDividendDate: string | null;
  earningsDate: string | null;
  earningsCall?: "AMC" | "BMO" | null;
  summary: string | null;
  website: string | null;
  country: string | null;
  employees: number | null;
  previousClose: number | null;
  bookValue: number | null;
  floatShares: number | null;
  shortRatio: number | null;
  sharesShort: number | null;
  insiderPercent: number | null;
  institutionPercent: number | null;
  totalCash: number | null;
  totalCashPerShare: number | null;
  ebitda: number | null;
  netIncome: number | null;
  totalDebt: number | null;
  exchange: string | null;
  ipoDate: string | null;
  updatedAt: string;
}

export interface CompanyOfficerRow {
  name: string;
  title: string;
}

export interface InsiderTradeRow {
  date: string | null;
  name: string;
  relation: string;
  text: string;
  shares: number | null;
  value: number | null;
}

export interface RankedStock extends StockSnapshot {
  quant: QuantResult;
  dividends: DividendGrades;
  wallStreet: QuantRating | null;
  upside: number | null;
}

export type ChartRange = "1d" | "5d" | "10d" | "1m" | "3m" | "6m" | "1y" | "5y";

export interface ChartPoint {
  date: string;
  close: number;
  volume: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
}

export interface StockNewsItem {
  id: string;
  title: string;
  publisher: string;
  link: string | null;
  publishedAt: string | null;
  thumbnail: string | null;
}

export interface FinancialRow {
  date: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  eps: number | null;
  operatingCashFlow: number | null;
  freeCashFlow: number | null;
  totalAssets: number | null;
  totalDebt: number | null;
  cash: number | null;
  shares: number | null;
}

export interface EarningsPrint {
  period: string;
  quarter: string | null;
  actual: number | null;
  estimate: number | null;
  surprisePercent: number | null;
}

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
}

export interface Holding {
  id: string;
  symbol: string;
  shares: number;
  costBasis: number;
  purchasedAt: string;
  notes: string;
}

export interface Portfolio {
  id: string;
  name: string;
  holdings: Holding[];
}

export interface Note {
  id: string;
  symbol: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedScreen {
  id: string;
  name: string;
  filters: ScreenerFilters;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  kind: "price" | "rating";
  direction: "above" | "below";
  value: number;
  rating?: QuantRating;
  triggeredAt: string | null;
  createdAt: string;
}

export interface ScreenerFilters {
  query?: string;
  sectors?: string[];
  minMarketCap?: number | null;
  maxMarketCap?: number | null;
  ratings?: QuantRating[];
  minDividendYield?: number | null;
  maxPe?: number | null;
  minGrade?: Partial<Record<FactorKey, LetterGrade>>;
}

export interface AppStore {
  watchlists: Watchlist[];
  portfolios: Portfolio[];
  notes: Note[];
  screens: SavedScreen[];
  alerts: PriceAlert[];
}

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

export interface BondLiveQuote {
  symbol: string;
  price: number | null;
  changePercent: number | null;
  sparkline: number[];
  sparklineChange: number | null;
}

export interface TreasuryRate {
  symbol: string;
  label: string;
  yieldPct: number | null;
  changePercent: number | null;
}
