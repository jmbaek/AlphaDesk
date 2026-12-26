import type { Quote } from "yahoo-finance2/modules/quote";
import { readCacheStaleOk } from "@/lib/cache";
import { jsonError, jsonOk } from "@/lib/http";
import { getUniverseView, loadSnapshot, parseEarningsCall } from "@/lib/snapshots";
import {
  attachSparkline,
  loadSparklines,
  sparklineChange,
  sparklineCloses,
  sparklineForRow,
} from "@/lib/sparkline";
import { readStore } from "@/lib/store";
import { getQuotes } from "@/lib/yahoo";
import { normalizeSymbol } from "@/lib/format";
import { liveQuoteFields, type QuoteLike } from "@/lib/live-quotes";
import type { ChartPoint } from "@/lib/types";

export const dynamic = "force-dynamic";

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

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    // Lightweight endpoint to fetch sparklines & live quotes for visible rows
    const sparklinesParam = searchParams.get("sparklines");
    if (sparklinesParam) {
      const requested = sparklinesParam
        .split(",")
        .map(normalizeSymbol)
        .filter(Boolean)
        .slice(0, 30);

      const [quotes, sparkMap] = await Promise.all([
        requested.length ? getQuotes(requested) : Promise.resolve([]),
        requested.length ? loadSparklines(requested) : Promise.resolve(new Map<string, number[]>()),
      ]);

      const quotesMap = new Map(quotes.map((q) => [normalizeSymbol(q.symbol), q]));
      const result: Record<
        string,
        {
          sparkline: number[];
          sparklineChange: number | null;
          price?: number | null;
          changePercent?: number | null;
        }
      > = {};

      for (const sym of requested) {
        const quote = quotesMap.get(sym);
        const live = quote ? liveQuoteFields(quote as QuoteLike) : null;
        const sp = sparklineForRow(sparkMap.get(sym), live?.price);
        result[sym] = {
          sparkline: sp,
          sparklineChange: sparklineChange(sp),
          ...(live?.price != null ? { price: live.price } : {}),
          ...(live?.changePercent != null ? { changePercent: live.changePercent } : {}),
        };
      }

      return jsonOk({ sparklines: result });
    }

    const tab = searchParams.get("tab") || "this-week";
    const query = (searchParams.get("query") || "").trim().toLowerCase();
    const refresh = searchParams.get("refresh") === "1";

    const [universeView, store] = await Promise.all([
      getUniverseView(),
      readStore(),
    ]);

    const watchlistSymbols = new Set(
      store.watchlists.flatMap((w) => w.symbols.map(normalizeSymbol)).filter(Boolean),
    );
    const portfolioSymbols = new Set(
      store.portfolios.flatMap((p) => p.holdings.map((h) => normalizeSymbol(h.symbol))).filter(Boolean),
    );
    const mySymbols = new Set([...watchlistSymbols, ...portfolioSymbols]);

    const existingSymbols = new Set(universeView.stocks.map((s) => s.symbol));
    const missingMySymbols = [...mySymbols].filter((sym) => !existingSymbols.has(sym));

    const allStocks = [...universeView.stocks];
    if (missingMySymbols.length) {
      const extra = (
        await Promise.all(missingMySymbols.map((sym) => loadSnapshot(sym, false)))
      ).filter(Boolean);
      allStocks.push(...(extra as typeof universeView.stocks));
    }

    const todayYmd = getMarketDateYmd();

    const withEarnings = allStocks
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
      const isMy = item.isWatchlist || item.isPortfolio;
      if (item.daysUntil >= 0 && item.daysUntil <= 7) {
        thisWeekCount++;
      }
      if (isMy && item.daysUntil >= 0) {
        myStocksCount++;
      }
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

    let filtered = relevantAll.filter((item) => {
      if (tab === "my-stocks") {
        return Boolean(item.isWatchlist || item.isPortfolio) && item.daysUntil >= 0;
      }
      return item.daysUntil >= 0 && item.daysUntil <= 7;
    });

    if (query) {
      filtered = filtered.filter(
        (item) =>
          item.symbol.toLowerCase().includes(query) ||
          (item.name && item.name.toLowerCase().includes(query)),
      );
    }

    const prioritySymbols = new Set<string>();
    for (const s of filtered.slice(0, 25)) prioritySymbols.add(s.symbol);
    for (const sym of mySymbols) prioritySymbols.add(sym);

    const priorityList = [...prioritySymbols];
    const quotesMap = new Map<string, Quote>();
    const sparklinesMap = new Map<string, number[]>();

    if (refresh && priorityList.length) {
      const [liveQuotes, liveSparks] = await Promise.all([
        getQuotes(priorityList),
        loadSparklines(priorityList.slice(0, 25)),
      ]);
      for (const q of liveQuotes) {
        quotesMap.set(normalizeSymbol(q.symbol), q);
      }
      for (const [k, v] of liveSparks.entries()) {
        sparklinesMap.set(k, v);
      }
    } else if (priorityList.length) {
      await Promise.all(
        priorityList.map(async (sym) => {
          const [cachedQuote, cachedChart] = await Promise.all([
            readCacheStaleOk<Quote>(`quote:${sym}`),
            readCacheStaleOk<ChartPoint[]>(`chart:${sym}:1y`),
          ]);
          if (cachedQuote.value) {
            quotesMap.set(sym, cachedQuote.value);
          }
          if (cachedChart.value?.length) {
            sparklinesMap.set(sym, sparklineCloses(cachedChart.value));
          }
        }),
      );
    }

    const toRow = (s: (typeof withEarnings)[number]) => {
      const quote = quotesMap.get(s.symbol);
      const live = quote ? liveQuoteFields(quote as QuoteLike) : null;

      const baseRow = {
        symbol: s.symbol,
        name: quote?.longName || quote?.shortName || s.name,
        date: s.earningsDate!,
        dateYmd: s.dateYmd,
        call: s.earningsCall ?? parseEarningsCall(s.earningsDate),
        daysUntil: s.daysUntil,
        price: live?.price ?? s.price,
        changePercent: live?.changePercent ?? s.changePercent,
        quant: s.quant ? { rating: s.quant.rating, score: s.quant.score } : null,
        wallStreet: s.wallStreet,
        pe: s.pe,
        dividendYield: s.dividendYield,
        isWatchlist: s.isWatchlist,
        isPortfolio: s.isPortfolio,
      };
      return attachSparkline(baseRow, sparklinesMap);
    };

    const rows = filtered.map(toRow);
    const allRows = relevantAll.map(toRow);

    return jsonOk({
      earnings: rows,
      allEarnings: allRows,
      today: todayYmd,
      updatedAt: universeView.updatedAt,
      nextUpcoming,
      counts: {
        thisWeek: thisWeekCount,
        myStocks: myStocksCount,
      },
    });
  } catch (error) {
    console.error("GET /api/earnings error:", error);
    return jsonError(error instanceof Error ? error.message : "Failed to load earnings", 500);
  }
}
