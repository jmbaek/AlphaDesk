import { asChangeRatio, asNumber, normalizeSymbol, returnFromPrices } from "@/lib/format";
import { getQuotes } from "@/lib/yahoo";

export interface QuoteLike {
  symbol?: string;
  shortName?: string;
  longName?: string;
  marketState?: string;
  regularMarketPrice?: number;
  regularMarketChange?: number;
  regularMarketChangePercent?: number;
  regularMarketPreviousClose?: number;
  preMarketPrice?: number;
  postMarketPrice?: number;
  marketCap?: number;
}

export interface LivePriceFields {
  symbol: string;
  price?: number | null;
  change?: number | null;
  changePercent?: number | null;
  marketCap?: number | null;
  previousClose?: number | null;
  targetMeanPrice?: number | null;
  upside?: number | null;
}

function quoteRealtimePrice(quote?: QuoteLike | null): number | null {
  if (!quote) return null;
  const state = quote.marketState ?? "REGULAR";
  if (state === "PRE" || state === "PREPRE") {
    return asNumber(quote.preMarketPrice) ?? asNumber(quote.regularMarketPrice);
  }
  if (state === "POST" || state === "POSTPOST") {
    return asNumber(quote.postMarketPrice) ?? asNumber(quote.regularMarketPrice);
  }
  return asNumber(quote.regularMarketPrice);
}

export function liveQuoteFields(quote?: QuoteLike | null): {
  price: number | null;
  change: number | null;
  changePercent: number | null;
  marketCap: number | null;
  previousClose: number | null;
} {
  const price = quoteRealtimePrice(quote);
  const previousClose = asNumber(quote?.regularMarketPreviousClose);
  const changePercent =
    returnFromPrices(price, previousClose) ??
    asChangeRatio({
      percent: quote?.regularMarketChangePercent,
      change: quote?.regularMarketChange,
      price,
      previousClose,
    });
  const change =
    price != null && previousClose != null ? price - previousClose : asNumber(quote?.regularMarketChange);
  return {
    price,
    change,
    changePercent,
    marketCap: asNumber(quote?.marketCap),
    previousClose,
  };
}

export function applyLiveQuote<T extends LivePriceFields>(row: T, quote?: unknown): T {
  if (!quote || typeof quote !== "object") return row;
  const live = liveQuoteFields(quote as QuoteLike);
  const price = live.price ?? row.price ?? null;
  const previousClose = live.previousClose ?? row.previousClose ?? null;
  const changePercent =
    returnFromPrices(price, previousClose) ?? live.changePercent ?? row.changePercent ?? null;
  const change =
    price != null && previousClose != null ? price - previousClose : live.change ?? row.change ?? null;
  const marketCap = live.marketCap ?? row.marketCap ?? null;
  const upside =
    price != null && row.targetMeanPrice != null && row.targetMeanPrice !== 0
      ? row.targetMeanPrice / price - 1
      : row.upside;

  return {
    ...row,
    price,
    change,
    changePercent,
    marketCap,
    ...(row.previousClose !== undefined ? { previousClose } : {}),
    ...(row.upside !== undefined || row.targetMeanPrice != null ? { upside } : {}),
  };
}

export async function overlayLiveQuotes<T extends LivePriceFields>(
  rows: T[],
  force = false,
): Promise<T[]> {
  if (!rows.length) return rows;
  try {
    const quotes = await getQuotes(
      rows.map((row) => row.symbol),
      force,
    );
    const bySymbol = new Map(
      quotes.map((quote) => [normalizeSymbol(quote.symbol ?? ""), quote]),
    );
    return rows.map((row) => applyLiveQuote(row, bySymbol.get(normalizeSymbol(row.symbol))));
  } catch (error) {
    console.error("Live quote overlay failed; keeping snapshot prices.", error);
    return rows;
  }
}
