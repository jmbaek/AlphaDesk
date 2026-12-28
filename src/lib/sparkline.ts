import { normalizeSymbol, returnFromPrices } from "@/lib/format";
import type { ChartPoint } from "@/lib/types";
import { getChart } from "@/lib/yahoo";

const SPARK_BARS = 63;

export function sparklineCloses(points: ChartPoint[]): number[] {
  return points
    .map((point) => point.close)
    .filter((value) => Number.isFinite(value))
    .slice(-SPARK_BARS);
}

export function sparklineForRow(
  closes: number[] | undefined,
  livePrice?: number | null,
): number[] {
  const sparkline = [...(closes ?? [])];
  if (!sparkline.length) return [];
  if (livePrice != null && Number.isFinite(livePrice)) {
    sparkline[sparkline.length - 1] = livePrice;
  }
  return sparkline;
}

export function sparklineChange(values: number[] | null | undefined): number | null {
  if (!values || values.length < 2) return null;
  return returnFromPrices(values[values.length - 1], values[0]);
}

export async function loadSparklines(
  symbols: string[],
  force = false,
): Promise<Map<string, number[]>> {
  const unique = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))];
  const bySymbol = new Map<string, number[]>();
  if (!unique.length) return bySymbol;

  await Promise.all(
    unique.map(async (symbol) => {
      try {
        const points = await getChart(symbol, "1y", force);
        bySymbol.set(symbol, sparklineCloses(points));
      } catch (error) {
        console.warn(`Sparkline chart failed for ${symbol}:`, error);
        bySymbol.set(symbol, []);
      }
    }),
  );
  return bySymbol;
}

export function attachSparkline<T extends { symbol: string; price?: number | null }>(
  row: T,
  bySymbol: Map<string, number[]>,
): T & { sparkline: number[]; sparklineChange: number | null } {
  const sparkline = sparklineForRow(bySymbol.get(normalizeSymbol(row.symbol)), row.price);
  return {
    ...row,
    sparkline,
    sparklineChange: sparklineChange(sparkline),
  };
}