import type { LetterGrade, QuantRating } from "./types";

export function normalizeSymbol(input: string): string {
  return input.trim().toUpperCase().replace(/\./g, "-");
}

export function formatNumber(
  value: number | null | undefined,
  digits = 2,
): string {
  if (value == null || Number.isNaN(value) || !Number.isFinite(value)) {
    return "—";
  }
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPrice(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  const digits = Math.abs(value) >= 1000 ? 2 : Math.abs(value) < 1 ? 4 : 2;
  return `$${formatNumber(value, digits)}`;
}

export function formatPercent(
  value: number | null | undefined,
  alreadyPercent = false,
): string {
  if (value == null || Number.isNaN(value)) return "—";
  const pct = alreadyPercent ? value : value * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${formatNumber(pct, 2)}%`;
}

export function formatCompact(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${formatNumber(value / 1e12, 2)}T`;
  if (abs >= 1e9) return `${formatNumber(value / 1e9, 2)}B`;
  if (abs >= 1e6) return `${formatNumber(value / 1e6, 2)}M`;
  if (abs >= 1e3) return `${formatNumber(value / 1e3, 2)}K`;
  return formatNumber(value, 0);
}

export function formatMarketCap(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `$${formatCompact(value)}`;
}

export function formatRatio(value: number | null | undefined, suffix = "x"): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${formatNumber(value, 2)}${suffix}`;
}

export function formatVolume(value: number | null | undefined): string {
  return formatCompact(value);
}

export function signedClass(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value) || value === 0) return "chg-flat";
  return value > 0 ? "chg-up" : "chg-down";
}

export function ratingClass(rating: QuantRating | null | undefined): string {
  if (!rating) return "rating-none";
  if (rating === "Strong Buy") return "rating-strong-buy";
  if (rating === "Buy") return "rating-buy";
  if (rating === "Hold") return "rating-hold";
  if (rating === "Sell") return "rating-sell";
  return "rating-strong-sell";
}

export function gradeClass(grade: LetterGrade | null | undefined): string {
  if (!grade) return "grade-none";
  if (grade.startsWith("A")) return "grade-a";
  if (grade.startsWith("B")) return "grade-b";
  if (grade.startsWith("C")) return "grade-c";
  if (grade.startsWith("D")) return "grade-d";
  return "grade-f";
}

export function wallStreetFromMean(mean: number | null | undefined): QuantRating | null {
  if (mean == null || Number.isNaN(mean)) return null;
  if (mean <= 1.5) return "Strong Buy";
  if (mean <= 2.5) return "Buy";
  if (mean <= 3.5) return "Hold";
  if (mean <= 4.5) return "Sell";
  return "Strong Sell";
}

export function scoreToRating(score: number): QuantRating {
  if (score >= 4.4) return "Strong Buy";
  if (score >= 3.6) return "Buy";
  if (score >= 2.6) return "Hold";
  if (score >= 1.8) return "Sell";
  return "Strong Sell";
}

export function percentileToGrade(percentile: number | null): LetterGrade | null {
  if (percentile == null || Number.isNaN(percentile)) return null;
  if (percentile >= 0.93) return "A+";
  if (percentile >= 0.85) return "A";
  if (percentile >= 0.77) return "A-";
  if (percentile >= 0.69) return "B+";
  if (percentile >= 0.61) return "B";
  if (percentile >= 0.53) return "B-";
  if (percentile >= 0.47) return "C+";
  if (percentile >= 0.39) return "C";
  if (percentile >= 0.31) return "C-";
  if (percentile >= 0.23) return "D+";
  if (percentile >= 0.15) return "D";
  if (percentile >= 0.08) return "D-";
  return "F";
}

export function gradeToFloor(grade: LetterGrade): number {
  const order: LetterGrade[] = [
    "A+",
    "A",
    "A-",
    "B+",
    "B",
    "B-",
    "C+",
    "C",
    "C-",
    "D+",
    "D",
    "D-",
    "F",
  ];
  return order.indexOf(grade);
}

export function gradeRank(grade: LetterGrade | null): number {
  if (!grade) return 99;
  return gradeToFloor(grade);
}

export function median(values: number[]): number | null {
  const clean = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!clean.length) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
}

export function percentileRank(value: number, peers: number[], higherIsBetter: boolean): number | null {
  const clean = peers.filter((item) => Number.isFinite(item));
  if (!clean.length || !Number.isFinite(value)) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const below = sorted.filter((item) => item < value).length;
  const equal = sorted.filter((item) => item === value).length;
  const raw = (below + 0.5 * equal) / sorted.length;
  return higherIsBetter ? raw : 1 - raw;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** `(current / previous) - 1` as a decimal ratio (0.0123 = +1.23%). */
export function returnFromPrices(
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null {
  const now = asNumber(current);
  const then = asNumber(previous);
  if (now == null || then == null || then === 0) return null;
  return now / then - 1;
}

/**
 * Daily change as a decimal ratio (0.0123 = +1.23%).
 * Prefer price vs previous close because Yahoo's quote API and quoteSummary
 * disagree on whether regularMarketChangePercent is percent points or a ratio.
 */
export function asChangeRatio(input: {
  percent?: number | null;
  change?: number | null;
  price?: number | null;
  previousClose?: number | null;
}): number | null {
  const fromPrices = returnFromPrices(input.price, input.previousClose);
  if (fromPrices != null) return fromPrices;
  const price = asNumber(input.price);
  const change = asNumber(input.change);
  if (price != null && change != null) {
    const previous = price - change;
    if (previous !== 0) return change / previous;
  }
  const percent = asNumber(input.percent);
  if (percent == null) return null;
  return Math.abs(percent) > 1 ? percent / 100 : percent;
}

export function asDate(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const date = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(ymd ? {} : { timeZone: MARKET_TZ }),
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatRelativeTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const deltaMs = Date.now() - date.getTime();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (deltaMs < minute) return "just now";
  if (deltaMs < hour) {
    const minutes = Math.max(1, Math.round(deltaMs / minute));
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  if (deltaMs < day) {
    const hours = Math.max(1, Math.round(deltaMs / hour));
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  if (deltaMs < 7 * day) {
    const days = Math.max(1, Math.round(deltaMs / day));
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  return formatDate(date.toISOString());
}

const MARKET_TZ = "America/New_York";

export type ChartAxisRange =
  | "1D"
  | "5D"
  | "10D"
  | "1M"
  | "3M"
  | "6M"
  | "1Y"
  | "5Y";

function asValidDate(value: string | number | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatChartTick(
  value: string | number | Date,
  range: ChartAxisRange,
): string {
  const date = asValidDate(value);
  if (!date) return "";
  if (range === "1D") {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: MARKET_TZ,
    });
  }
  if (range === "5D" || range === "10D" || range === "1M" || range === "3M") {
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: MARKET_TZ,
    });
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: MARKET_TZ,
  });
}

export function formatChartTooltipDate(
  value: string | number | Date,
  range?: ChartAxisRange,
): string {
  const date = asValidDate(value);
  if (!date) return "";
  if (range === "1D" || range === "5D" || range === "10D") {
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: MARKET_TZ,
    });
  }
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: MARKET_TZ,
  });
}
