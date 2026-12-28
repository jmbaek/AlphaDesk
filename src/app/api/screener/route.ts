import { overlayLiveQuotes } from "@/lib/live-quotes";
import {
  getRankedUniverse,
  getUniverseView,
  isUniverseRefreshing,
  kickUniverseRefresh,
  matchesFilters,
  UNIVERSE,
} from "@/lib/snapshots";
import { deleteScreen, readStore, saveScreen } from "@/lib/store";
import { jsonError, jsonOk, readJson } from "@/lib/http";
import type { RankedStock, ScreenerFilters } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const wait = searchParams.get("wait") === "1";
    const refresh = searchParams.get("refresh") === "1";
    const rescore = searchParams.get("rescore") === "1";

    if (rescore) {
      if (wait) {
        await getRankedUniverse(true);
      } else {
        kickUniverseRefresh(true);
      }
    }

    let view = await getUniverseView();

    if (!view.stocks.length) {
      if (wait) {
        const ranked = await getRankedUniverse(false);
        view = {
          stocks: ranked.stocks,
          updatedAt: ranked.updatedAt,
          fileName: null,
        };
      } else {
        kickUniverseRefresh(false);
      }
    }

    const query = (searchParams.get("q") || searchParams.get("query") || "").trim() || undefined;
    const sectorsParam = searchParams.get("sectors");
    const sectors = sectorsParam
      ? sectorsParam.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;
    const ratingsParam = searchParams.get("ratings");
    const ratings = ratingsParam
      ? ratingsParam.split(",").map((r) => r.trim()).filter(Boolean)
      : undefined;
    const minDividendYield = searchParams.has("minDividendYield")
      ? Number(searchParams.get("minDividendYield"))
      : null;
    const maxPe = searchParams.has("maxPe") ? Number(searchParams.get("maxPe")) : null;
    const minValueGrade =
      searchParams.get("value") || searchParams.get("minValueGrade") || undefined;

    const minGrade: Partial<Record<string, string>> = {};
    if (minValueGrade) minGrade.value = minValueGrade;

    const filtered = view.stocks.filter((stock: RankedStock) =>
      matchesFilters(stock, {
        query,
        sectors,
        ratings,
        minDividendYield,
        maxPe,
        minGrade,
      }),
    );

    const [liveStocks, store] = await Promise.all([
      overlayLiveQuotes(filtered, refresh),
      readStore(),
    ]);

    return jsonOk({
      stocks: liveStocks,
      screens: store.screens,
      warming: isUniverseRefreshing(),
      universe: view.stocks.length,
      target: UNIVERSE.length,
      updatedAt: view.updatedAt,
      quotesUpdatedAt: new Date().toISOString(),
      snapshotFile: view.fileName,
    });
  } catch (error) {
    console.error("GET /api/screener error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Failed to load screener data",
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<{
      action: "save" | "delete";
      name?: string;
      id?: string;
      filters?: ScreenerFilters;
    }>(request);

    if (body.action === "save") {
      if (!body.name) return jsonError("Screen name required");
      const screen = await saveScreen(body.name, body.filters || {});
      return jsonOk({ screen });
    }

    if (body.action === "delete") {
      if (!body.id) return jsonError("Screen ID required");
      await deleteScreen(body.id);
      return jsonOk({ ok: true });
    }

    return jsonError("Unknown action");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Screener action failed", 500);
  }
}
