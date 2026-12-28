import { jsonError, jsonOk, readJson } from "@/lib/http";
import {
  addToWatchlist,
  createWatchlist,
  readStore,
  removeFromWatchlist,
} from "@/lib/store";
import { getUniverseView } from "@/lib/snapshots";
import { getQuotes } from "@/lib/yahoo";
import { attachSparkline, loadSparklines } from "@/lib/sparkline";
import { normalizeSymbol } from "@/lib/format";
import { liveQuoteFields, type QuoteLike } from "@/lib/live-quotes";
import type { RankedStock } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get("refresh") === "1";
    const store = await readStore();
    const universeView = await getUniverseView();
    const rankedMap = new Map<string, RankedStock>(
      universeView.stocks.map((s) => [s.symbol, s]),
    );

    const allSymbols = [
      ...new Set(
        store.watchlists.flatMap((w) => w.symbols.map(normalizeSymbol)).filter(Boolean),
      ),
    ];

    const [quotes, sparklines] = await Promise.all([
      allSymbols.length ? getQuotes(allSymbols, refresh) : Promise.resolve([]),
      allSymbols.length ? loadSparklines(allSymbols, refresh) : Promise.resolve(new Map()),
    ]);

    const quotesMap = new Map(quotes.map((q) => [normalizeSymbol(q.symbol), q]));

    const lists = store.watchlists.map((wl) => {
      const rows = wl.symbols.map((sym) => {
        const symbol = normalizeSymbol(sym);
        const ranked = rankedMap.get(symbol);
        const quote = quotesMap.get(symbol);
        const live = quote ? liveQuoteFields(quote as QuoteLike) : null;

        const price = live?.price ?? ranked?.price ?? null;
        const changePercent = live?.changePercent ?? ranked?.changePercent ?? null;

        const baseRow = {
          symbol,
          name:
            quote?.longName ||
            quote?.shortName ||
            ranked?.name ||
            symbol,
          price,
          changePercent,
          quant: ranked?.quant ?? null,
          wallStreet: ranked?.wallStreet ?? null,
          pe:
            quote?.trailingPE != null
              ? Number(quote.trailingPE)
              : ranked?.pe ?? null,
          dividendYield:
            quote?.trailingAnnualDividendYield != null
              ? Number(quote.trailingAnnualDividendYield)
              : ranked?.dividendYield ?? null,
          sector: ranked?.sector ?? null,
        };

        return attachSparkline(baseRow, sparklines);
      });

      return {
        id: wl.id,
        name: wl.name,
        symbols: wl.symbols,
        rows,
      };
    });

    return jsonOk({ lists, updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("GET /api/watchlist error:", error);
    return jsonError(error instanceof Error ? error.message : "Failed to load watchlists", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<{
      action: "add" | "remove" | "create";
      symbol?: string;
      watchlistId?: string;
      name?: string;
    }>(request);

    if (body.action === "add") {
      if (!body.symbol) return jsonError("Symbol required");
      const list = await addToWatchlist(body.symbol, body.watchlistId || "default");
      return jsonOk({ ok: true, list });
    }

    if (body.action === "remove") {
      if (!body.symbol) return jsonError("Symbol required");
      const list = await removeFromWatchlist(body.symbol, body.watchlistId || "default");
      return jsonOk({ ok: true, list });
    }

    if (body.action === "create") {
      if (!body.name) return jsonError("Name required");
      const list = await createWatchlist(body.name);
      return jsonOk({ ok: true, list });
    }

    return jsonError("Unknown action");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Watchlist action failed", 500);
  }
}
