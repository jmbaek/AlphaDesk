"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { rollingSma } from "@/lib/finviz";
import {
  formatChartTick,
  formatChartTooltipDate,
  formatPrice,
  type ChartAxisRange,
} from "@/lib/format";
import { IS_STATIC } from "@/lib/static-mode";
import type { ChartPoint } from "@/lib/types";

export const RANGES = [
  { id: "1D", title: "1 Day", days: 1, isIntraday: true },
  { id: "5D", title: "5 Days", days: 5, isIntraday: true },
  { id: "10D", title: "10 Days", days: 10, isIntraday: true },
  { id: "1M", title: "1 Month", days: 31, isIntraday: false },
  { id: "3M", title: "3 Months", days: 93, isIntraday: false },
  { id: "6M", title: "6 Months", days: 186, isIntraday: false },
  { id: "1Y", title: "1 Year", days: 370, isIntraday: false },
  { id: "5Y", title: "5 Years", days: 2000, isIntraday: false },
] as const;

export type PriceChartRange = (typeof RANGES)[number]["id"];

export function PriceChart({
  symbol,
  points,
  showMovingAverages = false,
  height = 280,
  defaultRange = "1Y",
}: {
  symbol?: string;
  points: ChartPoint[];
  showMovingAverages?: boolean;
  height?: number;
  defaultRange?: PriceChartRange;
}) {
  const [range, setRange] = useState<PriceChartRange>(defaultRange);
  const [intradayData, setIntradayData] = useState<Record<string, ChartPoint[]>>({});
  const [loading, setLoading] = useState(false);

  const isIntraday = range === "1D" || range === "5D" || range === "10D";

  useEffect(() => {
    if (!symbol || IS_STATIC) return;
    if (range !== "1D" && range !== "5D" && range !== "10D") return;
    if (intradayData[range]) return;

    let cancelled = false;
    setLoading(true);
    fetch(`/api/stock/${encodeURIComponent(symbol)}?chartOnly=1&range=${range.toLowerCase()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Chart fetch failed");
        return res.json();
      })
      .then((data: { points?: ChartPoint[] }) => {
        if (!cancelled && Array.isArray(data.points) && data.points.length > 0) {
          setIntradayData((prev) => ({ ...prev, [range]: data.points! }));
        }
      })
      .catch((err) => {
        console.warn(`Failed to fetch ${range} for ${symbol}:`, err);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, range, intradayData]);

  const sliced = useMemo(() => {
    if (isIntraday && intradayData[range]?.length) {
      return intradayData[range];
    }

    if (!points.length) return [];

    const closes = points.map((point) => point.close);
    const sma20 = showMovingAverages && !isIntraday ? rollingSma(closes, 20) : [];
    const sma50 = showMovingAverages && !isIntraday ? rollingSma(closes, 50) : [];
    const sma200 = showMovingAverages && !isIntraday ? rollingSma(closes, 200) : [];

    const mapped = points.map((point, index) => ({
      ...point,
      sma20: sma20[index] ?? null,
      sma50: sma50[index] ?? null,
      sma200: sma200[index] ?? null,
    }));

    if (range === "1D") {
      return mapped.slice(-1);
    }
    if (range === "5D") {
      return mapped.slice(-5);
    }
    if (range === "10D") {
      return mapped.slice(-10);
    }

    const days = RANGES.find((item) => item.id === range)?.days ?? 370;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return mapped.filter((point) => new Date(point.date).getTime() >= cutoff);
  }, [points, range, intradayData, isIntraday, showMovingAverages]);

  const { minPrice, maxPrice } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const p of sliced) {
      if (p.close < min) min = p.close;
      if (p.close > max) max = p.close;
    }
    return { minPrice: min, maxPrice: max };
  }, [sliced]);

  const priceDelta = maxPrice - minPrice;
  const yTickFormatter = (value: number | string) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return "";
    if (priceDelta < 4 || num < 10) return `$${num.toFixed(2)}`;
    return `$${num.toFixed(0)}`;
  };

  if (!points.length && !sliced.length) {
    return <div className="panel p-6 text-sm muted">No price history available.</div>;
  }

  const first = sliced[0]?.close;
  const last = sliced[sliced.length - 1]?.close;
  const change = first != null && last != null ? last - first : 0;
  const changePct = first != null && first > 0 && last != null ? (change / first) * 100 : 0;
  const up = first != null && last != null ? last >= first : true;
  const stroke = up ? "#1b7a4e" : "#b42318";

  return (
    <div className="panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-[11px] uppercase tracking-[0.08em] muted">Price</div>
          {first != null && last != null && sliced.length > 1 && (
            <div className={`text-xs font-semibold ${up ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
              {up ? "+" : ""}{change.toFixed(2)} ({up ? "+" : ""}{changePct.toFixed(2)}%)
            </div>
          )}
          {loading && <span className="text-[11px] text-gray-400 animate-pulse">Loading...</span>}
          {showMovingAverages && !isIntraday && (
            <div className="flex gap-3 text-[10px] muted">
              <span><span className="mr-1 inline-block h-1.5 w-3 bg-[#2563eb] align-middle" />SMA20</span>
              <span><span className="mr-1 inline-block h-1.5 w-3 bg-[#c45c26] align-middle" />SMA50</span>
              <span><span className="mr-1 inline-block h-1.5 w-3 bg-[#7c3aed] align-middle" />SMA200</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.title}
              className={`px-2 py-1 text-xs transition-colors rounded ${range === item.id ? "bg-[var(--navy)] text-white font-medium shadow-xs" : "btn-ghost"}`}
              onClick={() => setRange(item.id)}
            >
              {item.id}
            </button>
          ))}
        </div>
      </div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={sliced}>
            <CartesianGrid stroke="#eee6d8" vertical={false} />
            <XAxis
              dataKey="date"
              interval="preserveStartEnd"
              minTickGap={range === "1D" ? 45 : 36}
              tickMargin={8}
              tickFormatter={(value) => formatChartTick(String(value), range as ChartAxisRange)}
              tick={{ fontSize: 11, fill: "#6b6458" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={["auto", "auto"]}
              tickFormatter={yTickFormatter}
              tick={{ fontSize: 11, fill: "#6b6458" }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip
              contentStyle={{
                background: "#fffcf7",
                border: "1px solid #ddd4c4",
                borderRadius: 2,
              }}
              formatter={(value, name) => [
                formatPrice(Number(value)),
                name === "close" ? "Price" : String(name).toUpperCase(),
              ]}
              labelFormatter={(value) => formatChartTooltipDate(String(value), range as ChartAxisRange)}
            />
            <Area type="monotone" dataKey="close" stroke={stroke} fill={`${stroke}22`} strokeWidth={2} />
            {showMovingAverages && !isIntraday && (
              <>
                <Line type="monotone" dataKey="sma20" stroke="#2563eb" dot={false} strokeWidth={1.25} connectNulls />
                <Line type="monotone" dataKey="sma50" stroke="#c45c26" dot={false} strokeWidth={1.25} connectNulls />
                <Line type="monotone" dataKey="sma200" stroke="#7c3aed" dot={false} strokeWidth={1.25} connectNulls />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
