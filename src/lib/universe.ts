import names from "./universe.json";

export interface UniverseName {
  symbol: string;
  sector: string;
}

export const SECTORS = [
  "Technology",
  "Communication Services",
  "Consumer Cyclical",
  "Consumer Defensive",
  "Energy",
  "Financial Services",
  "Healthcare",
  "Industrials",
  "Basic Materials",
  "Real Estate",
  "Utilities",
] as const;

/** Russell 1000-style liquid US names, with a few extra high-attention tickers. */
export const UNIVERSE: UniverseName[] = names as UniverseName[];

const SECTOR_BY_SYMBOL = new Map(UNIVERSE.map((item) => [item.symbol, item.sector]));

export const INDEX_SYMBOLS = [
  { symbol: "^GSPC", name: "S&P 500" },
  { symbol: "^DJI", name: "Dow Jones" },
  { symbol: "^IXIC", name: "Nasdaq" },
  { symbol: "^RUT", name: "Russell 2000" },
  { symbol: "CL=F", name: "Crude Oil" },
  { symbol: "GC=F", name: "Gold" },
  { symbol: "BTC-USD", name: "Bitcoin" },
  { symbol: "^TNX", name: "10Y Yield" },
] as const;

export const DEFAULT_WATCHLIST = [
  "AAPL",
  "MSFT",
  "NVDA",
  "GOOGL",
  "AMZN",
  "META",
  "BRK-B",
  "JPM",
  "UNH",
  "LLY",
];

export function universeSymbols(): string[] {
  return UNIVERSE.map((item) => item.symbol);
}

export function sectorFor(symbol: string): string {
  return SECTOR_BY_SYMBOL.get(symbol.toUpperCase()) ?? "Unknown";
}

export function universeSize(): number {
  return UNIVERSE.length;
}
