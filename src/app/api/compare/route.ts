import { jsonError, jsonOk } from "@/lib/http";
import { analyzeSymbol, getUniverseView } from "@/lib/snapshots";
import { normalizeSymbol } from "@/lib/format";
import type { RankedStock } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawSymbols = searchParams.get("symbols") || "";
    const symbols = [
      ...new Set(
        rawSymbols
          .split(",")
          .map((s) => normalizeSymbol(s.trim()))
          .filter(Boolean),
      ),
    ];

    if (!symbols.length) {
      return jsonOk({ stocks: [] });
    }

    const universeView = await getUniverseView();
    const rankedMap = new Map<string, RankedStock>(
      universeView.stocks.map((s) => [s.symbol, s]),
    );

    const stocks = await Promise.all(
      symbols.map(async (symbol) => {
        const fromUniverse = rankedMap.get(symbol);
        if (fromUniverse) {
          return fromUniverse;
        }
        try {
          const analyzed = await analyzeSymbol(symbol, false);
          return analyzed.stock;
        } catch (err) {
          console.warn(`Compare symbol analysis failed for ${symbol}:`, err);
          return { symbol, error: true as const };
        }
      }),
    );

    return jsonOk({ stocks });
  } catch (error) {
    console.error("GET /api/compare error:", error);
    return jsonError(error instanceof Error ? error.message : "Failed to compare symbols", 500);
  }
}
