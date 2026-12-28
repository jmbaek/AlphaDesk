import YahooFinance from "yahoo-finance2";
import { readStore } from "./store";
import { readCache, writeCache } from "./cache";
import {
  asDate,
  formatPercent,
  formatRelativeTime,
  normalizeSymbol,
} from "./format";
import { SECTOR_ETFS } from "./heatmap";
import { sectorFor, SECTORS } from "./universe";
import { getQuotes } from "./yahoo";

const yf = new YahooFinance({
  suppressNotices: ["yahooSurvey"],
  validation: {
    logErrors: false,
    logOptionsErrors: false,
  },
  queue: {
    concurrency: 6,
  },
});

const NEWS_CACHE_KEY = "news:sector-feed:v3";
const NEWS_CACHE_TTL = 3 * 60 * 1000; // 3 minutes

const SECTOR_SEARCH_QUERIES: Record<string, string> = {
  Technology: "Technology sector",
  "Communication Services": "Communication services sector",
  "Consumer Cyclical": "Consumer discretionary sector",
  "Consumer Defensive": "Consumer staples",
  Energy: "Energy sector",
  "Financial Services": "Financial sector",
  Healthcare: "Healthcare sector",
  Industrials: "Industrial sector",
  "Basic Materials": "Basic materials sector",
  "Real Estate": "Real estate sector",
  Utilities: "Utilities sector",
};

const SUBSCRIPTION_PUBLISHERS = [
  "the wall street journal",
  "wall street journal",
  "wsj",
  "barron's",
  "barrons",
  "financial times",
  "ft.com",
];

function requiresSubscription(publisher: string, link: string | null): boolean {
  const pub = publisher.toLowerCase();
  const url = (link ?? "").toLowerCase();
  return SUBSCRIPTION_PUBLISHERS.some((p) => pub.includes(p) || url.includes(p));
}

export {
  LEFT_SECTORS,
  RIGHT_SECTORS,
  type NewsArticle,
  type NewsPayload,
  type SectorNewsData,
  type UserStockMover,
} from "./news-types";
import {
  type NewsArticle,
  type NewsPayload,
  type SectorNewsData,
  type UserStockMover,
} from "./news-types";

// Aliases and company keywords to detect in news headlines
const COMPANY_ALIASES: Record<string, string[]> = {
  NVDA: ["nvidia"],
  TSLA: ["tesla", "cybercab", "cybertruck"],
  AAPL: ["apple", "iphone", "ipad", "macbook"],
  MSFT: ["microsoft", "azure"],
  AMZN: ["amazon", "aws"],
  META: ["meta", "meta platforms", "facebook", "instagram"],
  GOOGL: ["google", "alphabet"],
  GOOG: ["google", "alphabet"],
  LLY: ["eli lilly", "lilly", "zepbound", "mounjaro"],
  CEG: ["constellation energy"],
  BE: ["bloom energy"],
  GS: ["goldman sachs", "goldman"],
  AMD: ["amd", "advanced micro devices"],
  IONQ: ["ionq"],
  MU: ["micron", "cxmt"],
  LEN: ["lennar"],
  PLTR: ["palantir"],
  SPCX: ["spacex", "starlink"],
  CHEF: ["the chef's warehouse", "chef's warehouse"],
  ELF: ["e.l.f. beauty", "elf beauty"],
  ABEV: ["ambev"],
  CBT: ["cabot"],
  FSTR: ["l.b. foster", "lb foster"],
  APD: ["air products", "air products and chemicals"],
  VST: ["vistra"],
  TLN: ["talen energy"],
  VRT: ["vertiv"],
  DE: ["deere", "john deere"],
  CAT: ["caterpillar"],
  PCAR: ["paccar"],
  VZ: ["verizon"],
  T: ["at&t"],
  DIS: ["walt disney", "disney"],
  NFLX: ["netflix"],
  JNJ: ["johnson & johnson", "j&j"],
};

const THEMES: Array<{ label: string; regex: RegExp }> = [
  {
    label: "AI and chips",
    regex:
      /\b(ai|artificial intelligence|chips?|semiconductor|nvidia|data center|gpu|blackwell|processor|cxmt|memory stocks|tsmc|quantum)\b/i,
  },
  {
    label: "earnings and guidance",
    regex:
      /\b(earnings|q[1-4]|guidance|revenue|eps|profit|quarterly|results|pre-earnings|financial results|deliveries)\b/i,
  },
  {
    label: "oil and commodities",
    regex:
      /\b(oil|crude|petroleum|gas|commodities|energy boom|opec|fuel|drilling|natural gas)\b/i,
  },
  {
    label: "nuclear and clean energy",
    regex:
      /\b(nuclear|uranium|clean energy|power grid|power plant|reactors?|solar|bloom energy|constellation)\b/i,
  },
  {
    label: "analyst calls",
    regex:
      /\b(price target|upgrade[ds]?|downgrade[ds]?|analyst|rating|jefferies|goldman|wedbush|bullish|bearish|outperform|wall street)\b/i,
  },
  {
    label: "drug and trial news",
    regex:
      /\b(drug|fda|trial|clinical|weight loss|diabetes|zepbound|pharma|biotech|treatment|vaccine|therapy)\b/i,
  },
  {
    label: "food and staples",
    regex:
      /\b(staples|grocery|food|beverage|household|pricing power|consumer staples)\b/i,
  },
  {
    label: "retail and consumer",
    regex:
      /\b(retail|consumer|shopper|discretionary|spending|automotive|ev|cybercab|sales)\b/i,
  },
  {
    label: "regulatory and probes",
    regex:
      /\b(probe|investigation|regulatory|sec|doj|ftc|antitrust|safety|scrutiny|speeding)\b/i,
  },
  {
    label: "deal and acquisition",
    regex:
      /\b(acquisition|merger|buyout|deal|all-stock|buys|takeover|acquires|sale process)\b/i,
  },
  {
    label: "trade protection and domestic demand",
    regex:
      /\b(trade protection|tariff|tariffs|domestic demand|china rival|rivals)\b/i,
  },
];

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function newsThumbnail(
  resolutions?: Array<{ url?: string; width?: number; height?: number }>,
): string | null {
  if (!resolutions?.length) return null;
  const ranked = [...resolutions]
    .filter((item) => safeHttpUrl(item.url))
    .sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const fit =
    ranked.find((item) => (item.width ?? 0) >= 80) ?? ranked[ranked.length - 1];
  return safeHttpUrl(fit?.url);
}

function extractSymbolsFromHeadline(
  title: string,
  relatedTickers: string[] = [],
  userSymbols: Set<string>,
): string[] {
  const detected = new Set<string>();
  const lower = title.toLowerCase();

  // 1. Direct parenthesized tickers: (NVDA), (BE), (GS), (AAPL), etc.
  const parenMatches = title.match(/\(([A-Z0-9.-]{1,6})\)/g);
  if (parenMatches) {
    for (const match of parenMatches) {
      const sym = match.replace(/[\(\)]/g, "").toUpperCase();
      detected.add(sym);
    }
  }

  // 2. Known company aliases in title
  for (const [sym, keywords] of Object.entries(COMPANY_ALIASES)) {
    if (new RegExp(`\\b${sym}\\b`, "i").test(title)) {
      detected.add(sym);
      continue;
    }
    for (const kw of keywords) {
      if (lower.includes(kw.toLowerCase())) {
        detected.add(sym);
        break;
      }
    }
  }

  // 3. User symbols mentioned directly in the title
  for (const sym of userSymbols) {
    if (new RegExp(`\\b${sym}\\b`, "i").test(title)) {
      detected.add(sym);
    }
  }

  // 4. Any related ticker from Yahoo that is in the user's Watchlist or Portfolio
  for (const rel of relatedTickers) {
    const norm = normalizeSymbol(rel);
    if (userSymbols.has(norm)) {
      detected.add(norm);
    }
  }

  return [...detected];
}

function detectThemes(titles: string[]): string[] {
  const scores = new Map<string, number>();
  for (const title of titles) {
    for (const theme of THEMES) {
      if (theme.regex.test(title)) {
        scores.set(theme.label, (scores.get(theme.label) ?? 0) + 1);
      }
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label]) => label)
    .slice(0, 2);
}

function isToday(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  // Within last 28 hours counts as today's market session
  return now.getTime() - d.getTime() <= 28 * 60 * 60 * 1000;
}

function formatHeaderChange(val: number | null): string {
  if (val == null || Number.isNaN(val)) return "+0.0%";
  const pct = val * 100;
  const sign = pct > 0 ? "+" : pct < 0 ? "" : "+";
  return `${sign}${pct.toFixed(1)}%`;
}

export async function fetchSectorNews(force = false): Promise<NewsPayload> {
  if (!force) {
    const cached = await readCache<NewsPayload>(NEWS_CACHE_KEY);
    if (cached) return cached;
  }

  const store = await readStore();
  const watchlistSymbols = new Set(
    (store.watchlists[0]?.symbols ?? []).map(normalizeSymbol),
  );
  const portfolioSymbols = new Set(
    (store.portfolios[0]?.holdings ?? []).map((h) => normalizeSymbol(h.symbol)),
  );
  const allUserSymbols = new Set([
    ...watchlistSymbols,
    ...portfolioSymbols,
  ]);

  // Sector ETF symbols
  const etfSymbols = Object.values(SECTOR_ETFS);
  const quoteSymbols = [
    "SPY",
    "^GSPC",
    ...etfSymbols,
    ...allUserSymbols,
  ];

  // Fetch live quotes for ETF, SPY, and user stocks
  const quotes = await getQuotes(quoteSymbols, force).catch((err) => {
    console.warn("News quotes lookup failed:", err);
    return [];
  });

  const quoteMap = new Map<string, { price: number | null; changePercent: number | null }>();
  for (const q of quotes) {
    const sym = normalizeSymbol(q.symbol ?? "");
    const chg =
      typeof q.regularMarketChangePercent === "number"
        ? q.regularMarketChangePercent / 100
        : null;
    const price =
      typeof q.regularMarketPrice === "number" ? q.regularMarketPrice : null;
    quoteMap.set(sym, { price, changePercent: chg });
  }

  const spyQuote = quoteMap.get("SPY") ?? quoteMap.get("^GSPC");
  const spxChange = spyQuote?.changePercent ?? 0.0002;
  const spxDesc =
    Math.abs(spxChange) < 0.003
      ? "roughly flat"
      : spxChange > 0
        ? `up ${formatPercent(spxChange)}`
        : `down ${formatPercent(spxChange)}`;

  // Group user symbols by sector
  const userSymbolsBySector = new Map<string, string[]>();
  for (const sym of allUserSymbols) {
    const sec = sectorFor(sym);
    if (!userSymbolsBySector.has(sec)) {
      userSymbolsBySector.set(sec, []);
    }
    userSymbolsBySector.get(sec)!.push(sym);
  }

  // Fetch news for each sector in parallel
  const sectorResults: Record<string, SectorNewsData> = {};
  const allHighlightedArticles: NewsArticle[] = [];
  const seenArticleKeys = new Set<string>();

  await Promise.all(
    SECTORS.map(async (sector) => {
      const etf = SECTOR_ETFS[sector];
      const sectorUserSymbols = userSymbolsBySector.get(sector) ?? [];

      interface RawFetched {
        id: string;
        title: string;
        publisher: string;
        link: string | null;
        publishedAt: string | null;
        thumbnail: string | null;
        relatedTickers?: string[];
        fromQuery: string;
      }

      const fetchJobs: Array<Promise<RawFetched[]>> = [];

      // 1. Sector ETF search news
      fetchJobs.push(
        yf
          .search(etf, { quotesCount: 1, newsCount: 12 }, { validateResult: false })
          .then((raw) => {
            const res = raw as {
              news?: Array<{
                uuid?: string;
                link?: string;
                title?: string;
                publisher?: string;
                providerPublishTime?: unknown;
                thumbnail?: { resolutions?: Array<{ url?: string; width?: number; height?: number }> };
                relatedTickers?: string[];
              }>;
            };
            return (res.news ?? []).map((item) => ({
              id: String(item.uuid || item.link || item.title),
              title: String(item.title ?? "").trim(),
              publisher: String(item.publisher || "Yahoo Finance"),
              link: safeHttpUrl(item.link),
              publishedAt: asDate(item.providerPublishTime),
              thumbnail: newsThumbnail(item.thumbnail?.resolutions),
              relatedTickers: item.relatedTickers,
              fromQuery: etf,
            }));
          })
          .catch((err) => {
            console.warn(`Search news failed for ETF ${etf}:`, err);
            return [];
          }),
      );

      // 2. Sector thematic phrase news (e.g. "Financial sector", "Energy sector")
      const sectorPhrase = SECTOR_SEARCH_QUERIES[sector];
      if (sectorPhrase) {
        fetchJobs.push(
          yf
            .search(sectorPhrase, { quotesCount: 1, newsCount: 8 }, { validateResult: false })
            .then((raw) => {
              const res = raw as {
                news?: Array<{
                  uuid?: string;
                  link?: string;
                  title?: string;
                  publisher?: string;
                  providerPublishTime?: unknown;
                  thumbnail?: { resolutions?: Array<{ url?: string; width?: number; height?: number }> };
                  relatedTickers?: string[];
                }>;
              };
              return (res.news ?? []).map((item) => ({
                id: String(item.uuid || item.link || item.title),
                title: String(item.title ?? "").trim(),
                publisher: String(item.publisher || "Yahoo Finance"),
                link: safeHttpUrl(item.link),
                publishedAt: asDate(item.providerPublishTime),
                thumbnail: newsThumbnail(item.thumbnail?.resolutions),
                relatedTickers: item.relatedTickers,
                fromQuery: sectorPhrase,
              }));
            })
            .catch(() => []),
        );
      }

      // 3. User stocks in this sector
      for (const sym of sectorUserSymbols.slice(0, 4)) {
        fetchJobs.push(
          yf
            .search(sym, { quotesCount: 1, newsCount: 6 }, { validateResult: false })
            .then((raw) => {
              const res = raw as {
                news?: Array<{
                  uuid?: string;
                  link?: string;
                  title?: string;
                  publisher?: string;
                  providerPublishTime?: unknown;
                  thumbnail?: { resolutions?: Array<{ url?: string; width?: number; height?: number }> };
                  relatedTickers?: string[];
                }>;
              };
              return (res.news ?? []).map((item) => ({
                id: String(item.uuid || item.link || item.title),
                title: String(item.title ?? "").trim(),
                publisher: String(item.publisher || "Yahoo Finance"),
                link: safeHttpUrl(item.link),
                publishedAt: asDate(item.providerPublishTime),
                thumbnail: newsThumbnail(item.thumbnail?.resolutions),
                relatedTickers: item.relatedTickers,
                fromQuery: sym,
              }));
            })
            .catch(() => []),
        );
      }

      const queryResults = await Promise.all(fetchJobs);

      // Merge and deduplicate articles for this sector
      const rawSectorArticles: NewsArticle[] = [];
      const sectorSeenTitles = new Set<string>();

      for (const items of queryResults) {
        for (const item of items) {
          if (!item.title) continue;

          // Exclude news without thumbnail and news which require subscription
          if (!item.thumbnail || !item.thumbnail.trim()) continue;
          if (requiresSubscription(item.publisher, item.link)) continue;

          const titleKey = item.title.toLowerCase().replace(/\s+/g, " ");
          if (sectorSeenTitles.has(titleKey)) continue;
          sectorSeenTitles.add(titleKey);

          // Extract mentioned symbols
          const detected = extractSymbolsFromHeadline(
            item.title,
            item.relatedTickers,
            allUserSymbols,
          );

          // If this was fetched specifically for a user stock and the title discusses it
          if (
            item.fromQuery !== etf &&
            !detected.includes(item.fromQuery) &&
            (item.relatedTickers?.includes(item.fromQuery) ||
              new RegExp(`\\b${item.fromQuery}\\b`, "i").test(item.title))
          ) {
            detected.unshift(item.fromQuery);
          }

          const isWatch = detected.some((s) => watchlistSymbols.has(s));
          const isPort = detected.some((s) => portfolioSymbols.has(s));

          const article: NewsArticle = {
            id: item.id,
            title: item.title,
            publisher: item.publisher,
            link: item.link,
            publishedAt: item.publishedAt,
            thumbnail: item.thumbnail,
            symbols: detected,
            isWatchlist: isWatch,
            isPortfolio: isPort,
            sector,
          };

          rawSectorArticles.push(article);

          // Also collect for "On your lists"
          if (isWatch || isPort) {
            const globalKey = item.title.toLowerCase().trim();
            if (!seenArticleKeys.has(globalKey)) {
              seenArticleKeys.add(globalKey);
              allHighlightedArticles.push(article);
            }
          }
        }
      }

      // Sort sector articles: prioritize recency
      rawSectorArticles.sort((a, b) => {
        const aTime = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
        const bTime = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
        return bTime - aTime;
      });

      const sectorQuote = quoteMap.get(etf);
      const sectorChange = sectorQuote?.changePercent ?? null;

      // User stock movers in this sector
      const userStockMovers: UserStockMover[] = sectorUserSymbols.map((s) => {
        const isW = watchlistSymbols.has(s);
        const isP = portfolioSymbols.has(s);
        const lType: "watchlist" | "portfolio" | "both" =
          isW && isP ? "both" : isP ? "portfolio" : "watchlist";
        return {
          symbol: s,
          changePercent: quoteMap.get(s)?.changePercent ?? null,
          listType: lType,
        };
      });

      // Synthesis & Summaries
      const lead = rawSectorArticles[0];
      const titles = rawSectorArticles.map((a) => a.title);
      const themes = detectThemes(titles);
      const leadIsToday = lead ? isToday(lead.publishedAt) : false;

      // Generate "WHAT'S NEW"
      let whatsNew = "";
      if (!lead) {
        whatsNew = "No new headlines reported for this sector today.";
      } else if (leadIsToday) {
        const themeStr =
          themes.length > 0 ? themes.join(" and ") : "sector news";
        const otherCount = Math.max(0, rawSectorArticles.length - 1);
        whatsNew = `"${lead.title}" — the new stories cluster around ${themeStr}. ${
          otherCount > 0
            ? `${otherCount} other fresh headlines in this sector.`
            : "Fresh headline in this sector."
        }`;
      } else {
        const relTime = formatRelativeTime(lead.publishedAt);
        whatsNew = `No new headlines today. The latest is still "${lead.title}" (${lead.publisher}, ${relTime}).`;
      }

      // Generate "WHY [SECTOR] MOVES TODAY"
      let whyItMoves = "";
      const secChgVal = sectorChange ?? 0;
      let moveComparison = "";
      if (secChgVal > spxChange + 0.002) {
        moveComparison = `${sector} is up ${formatPercent(secChgVal)} today, ahead of the S&P 500 (${spxDesc}).`;
      } else if (secChgVal < spxChange - 0.002) {
        moveComparison = `${sector} is down ${formatPercent(secChgVal)} today, lagging the S&P 500 (${spxDesc}).`;
      } else {
        const dir = secChgVal >= 0 ? "up" : "down";
        moveComparison = `${sector} is ${dir} ${formatPercent(secChgVal)} today, in line with the S&P 500 (${spxDesc}).`;
      }

      let catalystStr = "";
      if (leadIsToday) {
        catalystStr =
          themes.length > 0
            ? `Headlines point to ${themes.join(" and ")}.`
            : `The lead story is "${lead.title}".`;
      } else {
        catalystStr = "No same-day catalyst showed up in the Yahoo feed.";
      }

      let userStocksStr = "";
      if (userStockMovers.length > 0) {
        const moversList = userStockMovers
          .map((m) => {
            const dir = (m.changePercent ?? 0) >= 0 ? "up" : "down";
            const typeLabel =
              m.listType === "both"
                ? "watchlist and portfolio"
                : m.listType;
            return `${m.symbol} is ${dir} ${formatPercent(m.changePercent)} (${typeLabel})`;
          })
          .join("; ");
        userStocksStr = ` On your lists: ${moversList}.`;
      }

      whyItMoves = `${moveComparison} ${catalystStr}${userStocksStr}`;

      sectorResults[sector] = {
        sector,
        etfSymbol: etf,
        changePercent: sectorChange,
        headerChangeFormatted: formatHeaderChange(sectorChange),
        whatsNew,
        whyItMoves,
        articles: rawSectorArticles.slice(0, 6),
        userStocks: userStockMovers,
      };
    }),
  );

  // Sort "On your lists" articles by recency
  allHighlightedArticles.sort((a, b) => {
    const aTime = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
    const bTime = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
    return bTime - aTime;
  });

  const payload: NewsPayload = {
    onYourLists: allHighlightedArticles.slice(0, 16),
    sectors: sectorResults,
    spxChangePercent: spxChange,
    updatedAt: new Date().toISOString(),
  };

  await writeCache(NEWS_CACHE_KEY, payload, NEWS_CACHE_TTL);
  return payload;
}
