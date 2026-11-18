export interface NewsArticle {
  id: string;
  title: string;
  publisher: string;
  link: string | null;
  publishedAt: string | null;
  thumbnail: string | null;
  symbols: string[];
  isWatchlist: boolean;
  isPortfolio: boolean;
  sector: string;
}

export interface UserStockMover {
  symbol: string;
  changePercent: number | null;
  listType: "watchlist" | "portfolio" | "both";
}

export interface SectorNewsData {
  sector: string;
  etfSymbol: string;
  changePercent: number | null;
  headerChangeFormatted: string;
  whatsNew: string;
  whyItMoves: string;
  articles: NewsArticle[];
  userStocks: UserStockMover[];
}

export interface NewsPayload {
  onYourLists: NewsArticle[];
  sectors: Record<string, SectorNewsData>;
  spxChangePercent: number | null;
  updatedAt: string;
}

export const LEFT_SECTORS = [
  "Technology",
  "Energy",
  "Consumer Defensive",
  "Industrials",
  "Basic Materials",
  "Consumer Cyclical",
] as const;

export const RIGHT_SECTORS = [
  "Communication Services",
  "Financial Services",
  "Real Estate",
  "Healthcare",
  "Utilities",
] as const;
