import { jsonError, jsonOk, readJson } from "@/lib/http";
import {
  addHolding,
  deleteHolding,
  readStore,
  updateHolding,
} from "@/lib/store";
import { getUniverseView } from "@/lib/snapshots";
import { getQuotes } from "@/lib/yahoo";
import { normalizeSymbol, scoreToRating } from "@/lib/format";
import { liveQuoteFields, type QuoteLike } from "@/lib/live-quotes";
import type { Holding, RankedStock } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get("refresh") === "1";
    const store = await readStore();
    const portfolio = store.portfolios[0] ?? { id: "default", name: "Personal", holdings: [] };
    const universeView = await getUniverseView();
    const rankedMap = new Map<string, RankedStock>(
      universeView.stocks.map((s) => [s.symbol, s]),
    );

    const symbols = [
      ...new Set(portfolio.holdings.map((h) => normalizeSymbol(h.symbol)).filter(Boolean)),
    ];

    const quotes = symbols.length ? await getQuotes(symbols, refresh) : [];
    const quotesMap = new Map(quotes.map((q) => [normalizeSymbol(q.symbol), q]));

    let totalMarketValue = 0;
    let totalCost = 0;

    const interim = portfolio.holdings.map((h) => {
      const symbol = normalizeSymbol(h.symbol);
      const ranked = rankedMap.get(symbol);
      const quote = quotesMap.get(symbol);
      const live = quote ? liveQuoteFields(quote as QuoteLike) : null;

      const price = live?.price ?? ranked?.price ?? null;

      const shares = Number(h.shares) || 0;
      const costBasis = Number(h.costBasis) || 0;
      const marketValue = price != null ? shares * price : null;
      const cost = shares * costBasis;
      const pnl = marketValue != null ? marketValue - cost : null;
      const pnlPct = cost > 0 && pnl != null ? pnl / cost : null;

      if (marketValue != null) totalMarketValue += marketValue;
      totalCost += cost;

      return {
        id: h.id,
        symbol,
        name:
          quote?.longName ||
          quote?.shortName ||
          ranked?.name ||
          symbol,
        shares,
        costBasis,
        price,
        marketValue,
        cost,
        pnl,
        pnlPct,
        sector: ranked?.sector || "Other",
        quant: ranked?.quant ?? null,
      };
    });

    const holdings = interim.map((h) => ({
      ...h,
      weight: totalMarketValue > 0 && h.marketValue != null ? h.marketValue / totalMarketValue : 0,
    }));

    const totalPnl = totalMarketValue - totalCost;
    const totalPnlPct = totalCost > 0 ? totalPnl / totalCost : null;

    const sectors: Record<string, number> = {};
    for (const h of holdings) {
      if (h.marketValue && totalMarketValue > 0) {
        sectors[h.sector] = (sectors[h.sector] || 0) + h.marketValue / totalMarketValue;
      }
    }

    let weightedScoreSum = 0;
    let scoredWeight = 0;
    let scoredCount = 0;

    for (const h of holdings) {
      if (h.quant?.score != null && h.marketValue != null && totalMarketValue > 0) {
        const weight = h.marketValue / totalMarketValue;
        weightedScoreSum += h.quant.score * weight;
        scoredWeight += weight;
        scoredCount++;
      }
    }

    const healthScore = scoredWeight > 0 ? Number((weightedScoreSum / scoredWeight).toFixed(2)) : null;
    const healthRating = healthScore != null ? scoreToRating(healthScore) : null;
    const coverage = holdings.length > 0 ? scoredCount / holdings.length : 0;

    return jsonOk({
      portfolio: { holdings },
      totals: {
        marketValue: totalMarketValue,
        cost: totalCost,
        pnl: totalPnl,
        pnlPct: totalPnlPct,
      },
      health: {
        score: healthScore,
        rating: healthRating,
        coverage,
        count: holdings.length,
      },
      sectors,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/portfolio error:", error);
    return jsonError(error instanceof Error ? error.message : "Failed to load portfolio", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<{
      action: "add" | "delete" | "update";
      id?: string;
      symbol?: string;
      shares?: number | string;
      costBasis?: number | string;
      patch?: Partial<Holding>;
    }>(request);

    if (body.action === "add") {
      if (!body.symbol) return jsonError("Symbol required");
      const holding = await addHolding({
        symbol: normalizeSymbol(body.symbol),
        shares: Number(body.shares) || 0,
        costBasis: Number(body.costBasis) || 0,
        purchasedAt: new Date().toISOString().slice(0, 10),
        notes: "",
      });
      return jsonOk({ ok: true, holding });
    }

    if (body.action === "delete") {
      if (!body.id) return jsonError("Holding ID required");
      await deleteHolding(body.id);
      return jsonOk({ ok: true });
    }

    if (body.action === "update") {
      if (!body.id || !body.patch) return jsonError("Holding ID and patch required");
      const holding = await updateHolding(body.id, body.patch);
      return jsonOk({ ok: true, holding });
    }

    return jsonError("Unknown action");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Portfolio action failed", 500);
  }
}
