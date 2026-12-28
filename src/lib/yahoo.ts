import YahooFinance from "yahoo-finance2";
import type { Quote } from "yahoo-finance2/modules/quote";
import type { QuoteSummaryResult } from "yahoo-finance2/modules/quoteSummary";
import { readCache, readCacheStaleOk, writeCache } from "./cache";
import { asDate, normalizeSymbol } from "./format";
import type { ChartPoint, ChartRange, StockNewsItem } from "./types";

const yahooFinance = new YahooFinance({
  suppressNotices: ["yahooSurvey"],
  validation: {
    logErrors: false,
    logOptionsErrors: false,
  },
  queue: {
    concurrency: 8,
  },
});

const inflight = new Map<string, Promise<unknown>>();

function coalesce<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

async function liveOrStale<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number,
): Promise<T> {
  return coalesce(key, async () => {
    try {
      const value = await fetcher();
      await writeCache(key, value, ttlMs);
      return value;
    } catch (error) {
      const stale = await readCacheStaleOk<T>(key);
      if (stale.value) {
        console.warn(`Live fetch failed for ${key}; using last saved copy.`, error);
        return stale.value;
      }
      throw error;
    }
  });
}

const QUOTE_TTL = 30 * 1000;
const SUMMARY_TTL = 45 * 60 * 1000;
const CHART_TTL = 30 * 60 * 1000;
const SCREEN_TTL = 2 * 60 * 1000;
const NEWS_TTL = 10 * 60 * 1000;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(label: string, fn: () => Promise<T>, ms = 12000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(label: string, fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await withTimeout(label, fn);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`${label} failed (attempt ${attempt}/${attempts}): ${message}`);
      if (attempt < attempts) {
        await sleep(350 * attempt);
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`${label} failed: ${String(lastError)}`);
}

export async function searchSymbols(query: string) {
  const trimmed = query.trim();
  if (trimmed.length < 1) return [];
  const result = (await withRetry(`search:${trimmed}`, () =>
    yahooFinance.search(
      trimmed,
      {
        quotesCount: 8,
        newsCount: 0,
      },
      { validateResult: false },
    ),
  )) as { quotes?: Array<Record<string, unknown>> };
  return (result.quotes ?? [])
    .filter((quote) => "symbol" in quote && Boolean(quote.symbol))
    .map((quote) => ({
      symbol: String(quote.symbol),
      name:
        ("shortname" in quote && quote.shortname) ||
        ("longname" in quote && quote.longname) ||
        String(quote.symbol),
      type: "quoteType" in quote ? String(quote.quoteType ?? "") : "",
      exchange: "exchDisp" in quote ? String(quote.exchDisp ?? "") : "",
    }));
}

async function rememberQuote(
  bySymbol: Map<string, Quote>,
  quote: Quote | null | undefined,
  requested?: string,
): Promise<void> {
  if (!quote) return;
  const symbol = quote.symbol ? normalizeSymbol(quote.symbol) : requested;
  if (!symbol) return;
  bySymbol.set(symbol, quote);
  if (requested && requested !== symbol) bySymbol.set(requested, quote);
  await writeCache(`quote:${symbol}`, quote, QUOTE_TTL);
}

async function fetchQuoteBatch(batch: string[], bySymbol: Map<string, Quote>): Promise<void> {
  try {
    const quotes = (await withRetry(`quote:${batch.join(",")}`, () =>
      yahooFinance.quote(batch, undefined, { validateResult: false }),
    )) as Quote | Quote[];
    const list = Array.isArray(quotes) ? quotes : [quotes];
    await Promise.all(
      list.map((quote, index) => rememberQuote(bySymbol, quote, batch[index])),
    );
  } catch (error) {
    console.error("Live batch quote failed:", error);
    for (const symbol of batch) {
      try {
        const quote = (await withRetry(`quote:${symbol}`, () =>
          yahooFinance.quote(symbol, undefined, { validateResult: false }),
        )) as Quote;
        await rememberQuote(bySymbol, quote, symbol);
      } catch (inner) {
        const stale = await readCacheStaleOk<Quote>(`quote:${symbol}`);
        if (stale.value) {
          console.warn(`Using last quote for ${symbol} after live fetch failed.`, inner);
          bySymbol.set(symbol, stale.value);
        } else {
          console.error(`Quote failed for ${symbol}:`, inner);
        }
      }
    }
  }
}

export async function getQuotes(symbols: string[], force = false): Promise<Quote[]> {
  const unique = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))].sort();
  if (!unique.length) return [];

  return coalesce(`quotes:${force ? "live:" : ""}${unique.join(",")}`, async () => {
    const bySymbol = new Map<string, Quote>();
    const missing: string[] = [];

    if (force) {
      missing.push(...unique);
    } else {
      await Promise.all(
        unique.map(async (symbol) => {
          const cached = await readCache<Quote>(`quote:${symbol}`);
          if (cached) bySymbol.set(symbol, cached);
          else missing.push(symbol);
        }),
      );
    }

    const batches: string[][] = [];
    for (let i = 0; i < missing.length; i += 40) {
      batches.push(missing.slice(i, i + 40));
    }

    const concurrency = 4;
    for (let i = 0; i < batches.length; i += concurrency) {
      await Promise.all(
        batches.slice(i, i + concurrency).map((batch) => fetchQuoteBatch(batch, bySymbol)),
      );
    }

    for (const symbol of unique) {
      if (bySymbol.has(symbol)) continue;
      const stale = await readCacheStaleOk<Quote>(`quote:${symbol}`);
      if (stale.value) bySymbol.set(symbol, stale.value);
    }

    return unique.map((symbol) => bySymbol.get(symbol)).filter(Boolean) as Quote[];
  });
}

const SUMMARY_MODULES = [
  "assetProfile",
  "summaryProfile",
  "summaryDetail",
  "price",
  "quoteType",
  "defaultKeyStatistics",
  "financialData",
  "earnings",
  "earningsHistory",
  "earningsTrend",
  "recommendationTrend",
  "calendarEvents",
  "upgradeDowngradeHistory",
  "insiderTransactions",
] as const;

export async function getQuoteSummary(
  symbol: string,
  force = true,
): Promise<QuoteSummaryResult> {
  const key = `summary:${normalizeSymbol(symbol)}`;
  if (!force) {
    const cached = await readCacheStaleOk<QuoteSummaryResult>(key);
    if (cached.value && !cached.stale) return cached.value;
  }

  return liveOrStale(
    key,
    () =>
      withRetry(`quoteSummary:${symbol}`, () =>
        yahooFinance.quoteSummary(
          normalizeSymbol(symbol),
          { modules: [...SUMMARY_MODULES] },
          { validateResult: false },
        ),
      ) as Promise<QuoteSummaryResult>,
    SUMMARY_TTL,
  );
}

export async function getChart(
  symbol: string,
  range: ChartRange = "5y",
  force = false,
): Promise<ChartPoint[]> {
  const key = `chart:${normalizeSymbol(symbol)}:${range}`;

  if (!force) {
    const cached = await readCache<ChartPoint[]>(key);
    if (cached && cached.length > 0) return cached;
  }

  let period1: Date;
  let interval: "5m" | "15m" | "30m" | "1d" = "1d";
  let ttl = CHART_TTL;

  switch (range) {
    case "1d":
      period1 = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
      interval = "5m";
      ttl = 2 * 60 * 1000;
      break;
    case "5d":
      period1 = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      interval = "15m";
      ttl = 10 * 60 * 1000;
      break;
    case "10d":
      period1 = new Date(Date.now() - 16 * 24 * 60 * 60 * 1000);
      interval = "30m";
      ttl = 15 * 60 * 1000;
      break;
    case "1m":
      period1 = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
      interval = "1d";
      break;
    case "3m":
      period1 = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
      interval = "1d";
      break;
    case "6m":
      period1 = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000);
      interval = "1d";
      break;
    case "1y":
      period1 = new Date(Date.now() - 370 * 24 * 60 * 60 * 1000);
      interval = "1d";
      break;
    case "5y":
    default:
      period1 = new Date(Date.now() - 5 * 365 * 24 * 60 * 60 * 1000);
      interval = "1d";
      break;
  }

  return liveOrStale(
    key,
    async () => {
      const result = (await withRetry(`chart:${symbol}:${range}`, () =>
        yahooFinance.chart(
          normalizeSymbol(symbol),
          {
            period1,
            interval,
          },
          { validateResult: false },
        ),
      )) as {
        quotes?: Array<{
          date?: Date | string | number;
          close?: number | null;
          volume?: number | null;
          open?: number | null;
          high?: number | null;
          low?: number | null;
        }>;
      };
      let rawQuotes = (result.quotes ?? []).filter(
        (row): row is typeof row & { date: Date | string | number; close: number } =>
          row?.close != null && row.date != null,
      );

      if (range === "1d" && rawQuotes.length > 0) {
        // Isolate the latest trading day in America/New_York
        const latestDay = new Date(rawQuotes[rawQuotes.length - 1].date).toLocaleDateString("en-US", {
          timeZone: "America/New_York",
        });
        const dayQuotes = rawQuotes.filter(
          (q) =>
            new Date(q.date).toLocaleDateString("en-US", { timeZone: "America/New_York" }) === latestDay,
        );
        if (dayQuotes.length >= 2) {
          rawQuotes = dayQuotes;
        }
      } else if (range === "5d" && rawQuotes.length > 0) {
        const daysMap = new Map<string, typeof rawQuotes>();
        for (const q of rawQuotes) {
          const dKey = new Date(q.date).toLocaleDateString("en-US", { timeZone: "America/New_York" });
          if (!daysMap.has(dKey)) daysMap.set(dKey, []);
          daysMap.get(dKey)!.push(q);
        }
        const distinctDays = Array.from(daysMap.keys());
        if (distinctDays.length > 5) {
          const keepDays = new Set(distinctDays.slice(-5));
          rawQuotes = rawQuotes.filter((q) =>
            keepDays.has(new Date(q.date).toLocaleDateString("en-US", { timeZone: "America/New_York" })),
          );
        }
      } else if (range === "10d" && rawQuotes.length > 0) {
        const daysMap = new Map<string, typeof rawQuotes>();
        for (const q of rawQuotes) {
          const dKey = new Date(q.date).toLocaleDateString("en-US", { timeZone: "America/New_York" });
          if (!daysMap.has(dKey)) daysMap.set(dKey, []);
          daysMap.get(dKey)!.push(q);
        }
        const distinctDays = Array.from(daysMap.keys());
        if (distinctDays.length > 10) {
          const keepDays = new Set(distinctDays.slice(-10));
          rawQuotes = rawQuotes.filter((q) =>
            keepDays.has(new Date(q.date).toLocaleDateString("en-US", { timeZone: "America/New_York" })),
          );
        }
      }

      return rawQuotes.map((row) => ({
        date: new Date(row.date).toISOString(),
        close: Number(row.close),
        volume: row.volume == null ? null : Number(row.volume),
        open: row.open == null ? null : Number(row.open),
        high: row.high == null ? null : Number(row.high),
        low: row.low == null ? null : Number(row.low),
      }));
    },
    ttl,
  );
}

export async function getScreener(
  id:
    | "day_gainers"
    | "day_losers"
    | "most_actives"
    | "undervalued_large_caps"
    | "growth_technology_stocks",
  count = 12,
  force = false,
) {
  const key = `screener:${id}:${count}`;
  if (!force) {
    const cached = await readCache<unknown>(key);
    if (cached) return cached;
  }
  return liveOrStale(
    key,
    () =>
      withRetry(`screener:${id}`, () =>
        yahooFinance.screener({ scrIds: id, count }, undefined, { validateResult: false }),
      ),
    SCREEN_TTL,
  );
}

export async function getTrending(force = false) {
  const key = "trending:US";
  if (!force) {
    const cached = await readCache<unknown>(key);
    if (cached) return cached;
  }
  return liveOrStale(
    key,
    () =>
      withRetry("trending", () =>
        yahooFinance.trendingSymbols("US", { count: 12 }, { validateResult: false }),
      ),
    SCREEN_TTL,
  );
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

function newsThumbnail(
  resolutions?: Array<{ url?: string; width?: number; height?: number }>,
): string | null {
  if (!resolutions?.length) return null;
  const ranked = [...resolutions]
    .filter((item) => safeHttpUrl(item.url))
    .sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const fit = ranked.find((item) => (item.width ?? 0) >= 80) ?? ranked[ranked.length - 1];
  return safeHttpUrl(fit?.url);
}

const YAHOO_NEWS_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const CORP_SUFFIX =
  /,?\s+(?:inc|incorporated|corp|corporation|ltd|limited|plc|co|company|holdings|group|n\.?v\.?|s\.?a\.?)\.?$/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function companySearchTerms(ticker: string, quote?: Quote | null): string[] {
  const terms = new Set<string>([ticker]);
  const names = [quote?.shortName, quote?.longName, quote?.displayName];
  for (const raw of names) {
    if (!raw || typeof raw !== "string") continue;
    let name = raw.trim();
    for (let i = 0; i < 3; i += 1) {
      const next = name.replace(CORP_SUFFIX, "").trim();
      if (next === name) break;
      name = next;
    }
    name = name.replace(/,$/, "").trim();
    if (name.length >= 3) terms.add(name);
  }
  return [...terms];
}

function matchesSearchTerms(text: string, terms: string[]): boolean {
  const haystack = text.toLowerCase();
  return terms.some((term) => {
    const needle = term.toLowerCase();
    if (!needle) return false;
    if (/^[A-Z0-9.-]+$/i.test(term) && term.length <= 6) {
      return new RegExp(`\\b${escapeRegExp(needle)}\\b`, "i").test(text);
    }
    return haystack.includes(needle);
  });
}

function ncpUrl(value: unknown): string | null {
  if (typeof value === "string") return safeHttpUrl(value);
  if (value && typeof value === "object" && "url" in value) {
    return safeHttpUrl((value as { url?: unknown }).url);
  }
  return null;
}

function unwrapNcpItem(item: unknown): Record<string, unknown> | null {
  let node: unknown = item;
  for (let depth = 0; depth < 3; depth += 1) {
    if (!node || typeof node !== "object") return null;
    const record = node as Record<string, unknown>;
    if (typeof record.title === "string" && record.title.trim()) return record;
    if (record.content && typeof record.content === "object") {
      node = record.content;
      continue;
    }
    return null;
  }
  return null;
}

function newsRecency(item: StockNewsItem): number {
  if (!item.publishedAt) return 0;
  const time = new Date(item.publishedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function uniqueNews(items: StockNewsItem[]): StockNewsItem[] {
  const seen = new Set<string>();
  const unique: StockNewsItem[] = [];
  for (const item of items) {
    const titleKey = item.title.toLowerCase().replace(/\s+/g, " ");
    const key = item.id || titleKey;
    if (seen.has(key) || seen.has(titleKey)) continue;
    seen.add(key);
    seen.add(titleKey);
    unique.push(item);
  }
  return unique;
}

async function fetchNcpStream(
  queryRef: "latestNews" | "pressRelease",
  ticker: string,
  count: number,
): Promise<unknown[]> {
  const params = new URLSearchParams({
    queryRef,
    serviceKey: "ncp_fin",
    listName: `${ticker}-latest-news`,
    lang: "en-US",
    region: "US",
  });
  const response = await fetch(`https://finance.yahoo.com/xhr/ncp?${params.toString()}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: "https://finance.yahoo.com",
      Referer: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}/`,
      "User-Agent": YAHOO_NEWS_UA,
    },
    body: JSON.stringify({
      serviceConfig: {
        count,
        s: [ticker],
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`Yahoo ${queryRef} news HTTP ${response.status}`);
  }
  const json = (await response.json()) as {
    data?: { tickerStream?: { stream?: unknown[] } };
  };
  return json.data?.tickerStream?.stream ?? [];
}

function mapNcpHeadline(item: unknown, fallbackId: string): StockNewsItem | null {
  const record = unwrapNcpItem(item);
  if (!record) return null;
  const title = String(record.title ?? "").trim();
  if (!title) return null;
  const thumbnail = record.thumbnail as
    | { resolutions?: Array<{ url?: string; width?: number; height?: number }> }
    | undefined;
  const provider = record.provider as { displayName?: string } | undefined;
  return {
    id: String(record.id || fallbackId),
    title,
    publisher: String(provider?.displayName || "Yahoo Finance"),
    link: ncpUrl(record.canonicalUrl) ?? ncpUrl(record.clickThroughUrl),
    publishedAt: asDate(record.pubDate ?? record.displayTime),
    thumbnail: newsThumbnail(thumbnail?.resolutions),
  };
}

function headlineText(item: StockNewsItem): string {
  return item.title;
}

async function fetchSearchNews(ticker: string, count: number): Promise<StockNewsItem[]> {
  const result = (await withRetry(`search-news:${ticker}`, () =>
    yahooFinance.search(
      ticker,
      {
        quotesCount: 1,
        newsCount: count,
        enableFuzzyQuery: false,
        newsQueryId: "news_cie_ppe_prefix",
      },
      { validateResult: false },
    ),
  )) as {
    news?: Array<{
      uuid?: string;
      link?: string;
      title?: string;
      publisher?: string;
      providerPublishTime?: unknown;
      thumbnail?: { resolutions?: Array<{ url?: string; width?: number; height?: number }> };
    }>;
  };
  return (result.news ?? [])
    .map((item) => ({
      id: String(item.uuid || item.link || item.title),
      title: String(item.title ?? "").trim(),
      publisher: String(item.publisher || "Yahoo Finance"),
      link: safeHttpUrl(item.link),
      publishedAt: asDate(item.providerPublishTime),
      thumbnail: newsThumbnail(item.thumbnail?.resolutions),
    }))
    .filter((item) => item.title);
}

async function fetchSignificantDevs(ticker: string): Promise<StockNewsItem[]> {
  try {
    const insights = await withRetry(`insights:${ticker}`, () =>
      yahooFinance.insights(ticker, undefined, { validateResult: false }),
    );
    const sigDevs = (insights as { sigDevs?: Array<{ headline?: string; date?: unknown }> })
      ?.sigDevs;
    if (!Array.isArray(sigDevs)) return [];
    const items: StockNewsItem[] = [];
    sigDevs.forEach((item, index) => {
      const title = String(item?.headline ?? "").trim();
      if (!title) return;
      items.push({
        id: `sigdev:${ticker}:${index}:${title.slice(0, 48)}`,
        title,
        publisher: "Yahoo Finance",
        link: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}/news/`,
        publishedAt: asDate(item.date),
        thumbnail: null,
      });
    });
    return items;
  } catch (error) {
    console.warn(`Significant developments failed for ${ticker}:`, error);
    return [];
  }
}

export async function getStockNews(symbol: string, count = 8): Promise<StockNewsItem[]> {
  const ticker = normalizeSymbol(symbol);
  if (!ticker) return [];
  const key = `quote-news:${ticker}`;
  try {
    return await liveOrStale(
      key,
      async () => {
        const [ncpResults, quoteRows, sigDevs] = await Promise.all([
          Promise.allSettled([
            withRetry(`ncp-latest:${ticker}`, () => fetchNcpStream("latestNews", ticker, 20)),
            withRetry(`ncp-press:${ticker}`, () => fetchNcpStream("pressRelease", ticker, 10)),
          ]),
          getQuotes([ticker]).catch((error) => {
            console.warn(`News quote lookup failed for ${ticker}:`, error);
            return [] as Quote[];
          }),
          fetchSignificantDevs(ticker),
        ]);

        const ncpItems: unknown[] = [];
        for (const result of ncpResults) {
          if (result.status === "fulfilled") {
            ncpItems.push(...result.value);
          } else {
            console.warn(`Yahoo quote news source failed for ${ticker}:`, result.reason);
          }
        }

        let mapped = uniqueNews(
          ncpItems
            .map((item, index) => mapNcpHeadline(item, `${ticker}-ncp-${index}`))
            .filter((item): item is StockNewsItem => Boolean(item)),
        );

        if (!mapped.length) {
          try {
            mapped = await fetchSearchNews(ticker, Math.max(count, 12));
          } catch (error) {
            console.warn(`Search news fallback failed for ${ticker}:`, error);
          }
        }

        const terms = companySearchTerms(ticker, quoteRows[0]);
        const relevant = mapped.filter((item) => matchesSearchTerms(headlineText(item), terms));
        const ranked = uniqueNews(
          [...relevant, ...mapped, ...sigDevs].sort((a, b) => newsRecency(b) - newsRecency(a)),
        );
        const focused = uniqueNews(
          [...relevant, ...sigDevs].sort((a, b) => newsRecency(b) - newsRecency(a)),
        );
        const picked = focused.length >= Math.min(3, count) ? focused : ranked;
        return picked.slice(0, count);
      },
      NEWS_TTL,
    );
  } catch (error) {
    console.error(`News failed for ${ticker}:`, error);
    return [];
  }
}

export async function getFinancials(symbol: string) {
  const key = `financials:${normalizeSymbol(symbol)}`;
  const cached = await readCache<unknown[]>(key);
  if (cached) return cached;

  const period1 = new Date();
  period1.setFullYear(period1.getFullYear() - 6);

  try {
    return await liveOrStale(
      key,
      () =>
        withRetry(`financials:${symbol}`, () =>
          yahooFinance.fundamentalsTimeSeries(
            normalizeSymbol(symbol),
            {
              period1,
              type: "annual",
              module: "all",
            },
            { validateResult: false },
          ),
        ),
      SUMMARY_TTL,
    );
  } catch (error) {
    console.error(`Financials failed for ${symbol}:`, error);
    return [];
  }
}

export { yahooFinance };
