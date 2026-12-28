import { jsonError, jsonOk } from "@/lib/http";
import { normalizeSymbol } from "@/lib/format";
import { getChart } from "@/lib/yahoo";
import type { ChartRange } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VALID_RANGES: Set<string> = new Set([
  "1d",
  "5d",
  "10d",
  "1m",
  "3m",
  "6m",
  "1y",
  "5y",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> },
) {
  try {
    const { symbol: rawSymbol } = await context.params;
    const symbol = normalizeSymbol(rawSymbol);
    if (!symbol) {
      return jsonError("Symbol required", 400);
    }

    const { searchParams } = new URL(request.url);
    const rawRange = (searchParams.get("range") || "1y").toLowerCase();
    const range: ChartRange = VALID_RANGES.has(rawRange)
      ? (rawRange as ChartRange)
      : "1y";

    const points = await getChart(symbol, range);
    return jsonOk({ symbol, range, points });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Chart fetch failed";
    return jsonError(message, 500);
  }
}
