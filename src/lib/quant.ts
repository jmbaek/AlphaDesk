import type {
  DividendGrades,
  FactorKey,
  FactorMetric,
  FactorScore,
  QuantResult,
  StockSnapshot,
} from "./types";
import {
  median,
  percentileRank,
  percentileToGrade,
  scoreToRating,
} from "./format";

const FACTOR_WEIGHTS: Record<FactorKey, number> = {
  value: 0.25,
  growth: 0.2,
  profitability: 0.2,
  momentum: 0.2,
  epsRevisions: 0.15,
};

type DerivedSnapshot = StockSnapshot & {
  fcfYield: number | null;
  vsFiftyDay: number | null;
  vsTwoHundredDay: number | null;
  weekPosition: number | null;
  epsRevisionPct30d: number | null;
  epsRevisionPct90d: number | null;
  revisionBreadth: number | null;
  analystScore: number | null;
  upside: number | null;
};

interface MetricSpec {
  key: keyof DerivedSnapshot;
  label: string;
  higherIsBetter: boolean;
  format: "ratio" | "percent" | "number";
}

const FACTOR_SPECS: Record<FactorKey, { label: string; metrics: MetricSpec[] }> = {
  value: {
    label: "Value",
    metrics: [
      { key: "pe", label: "Trailing P/E", higherIsBetter: false, format: "ratio" },
      { key: "forwardPe", label: "Forward P/E", higherIsBetter: false, format: "ratio" },
      { key: "pb", label: "Price / Book", higherIsBetter: false, format: "ratio" },
      { key: "ps", label: "Price / Sales", higherIsBetter: false, format: "ratio" },
      { key: "peg", label: "PEG", higherIsBetter: false, format: "ratio" },
      { key: "evEbitda", label: "EV / EBITDA", higherIsBetter: false, format: "ratio" },
    ],
  },
  growth: {
    label: "Growth",
    metrics: [
      { key: "revenueGrowth", label: "Revenue growth", higherIsBetter: true, format: "percent" },
      { key: "earningsGrowth", label: "Earnings growth", higherIsBetter: true, format: "percent" },
      { key: "earningsQuarterlyGrowth", label: "Quarterly EPS growth", higherIsBetter: true, format: "percent" },
    ],
  },
  profitability: {
    label: "Profitability",
    metrics: [
      { key: "roe", label: "Return on equity", higherIsBetter: true, format: "percent" },
      { key: "roa", label: "Return on assets", higherIsBetter: true, format: "percent" },
      { key: "profitMargin", label: "Profit margin", higherIsBetter: true, format: "percent" },
      { key: "operatingMargin", label: "Operating margin", higherIsBetter: true, format: "percent" },
      { key: "grossMargin", label: "Gross margin", higherIsBetter: true, format: "percent" },
      { key: "fcfYield", label: "FCF yield", higherIsBetter: true, format: "percent" },
    ],
  },
  momentum: {
    label: "Momentum",
    metrics: [
      { key: "weekChange", label: "52-week change", higherIsBetter: true, format: "percent" },
      { key: "weekChangeVsSpx", label: "vs S&P 500 (1y)", higherIsBetter: true, format: "percent" },
      { key: "vsFiftyDay", label: "vs 50-day MA", higherIsBetter: true, format: "percent" },
      { key: "vsTwoHundredDay", label: "vs 200-day MA", higherIsBetter: true, format: "percent" },
      { key: "weekPosition", label: "52-week range position", higherIsBetter: true, format: "percent" },
    ],
  },
  epsRevisions: {
    label: "EPS Revisions",
    metrics: [
      { key: "epsRevisionPct30d", label: "EPS estimate 30d change", higherIsBetter: true, format: "percent" },
      { key: "epsRevisionPct90d", label: "EPS estimate 90d change", higherIsBetter: true, format: "percent" },
      { key: "revisionBreadth", label: "Up vs down revisions", higherIsBetter: true, format: "number" },
      { key: "analystScore", label: "Wall Street score", higherIsBetter: true, format: "number" },
      { key: "upside", label: "Price target upside", higherIsBetter: true, format: "percent" },
    ],
  },
};

function derive(snapshot: StockSnapshot): DerivedSnapshot {
  const price = snapshot.price;
  const fcfYield =
    snapshot.freeCashflow != null && snapshot.marketCap
      ? snapshot.freeCashflow / snapshot.marketCap
      : null;
  const vsFiftyDay =
    price != null && snapshot.fiftyDayAverage
      ? price / snapshot.fiftyDayAverage - 1
      : null;
  const vsTwoHundredDay =
    price != null && snapshot.twoHundredDayAverage
      ? price / snapshot.twoHundredDayAverage - 1
      : null;
  const weekPosition =
    price != null &&
    snapshot.fiftyTwoWeekHigh != null &&
    snapshot.fiftyTwoWeekLow != null &&
    snapshot.fiftyTwoWeekHigh !== snapshot.fiftyTwoWeekLow
      ? (price - snapshot.fiftyTwoWeekLow) /
        (snapshot.fiftyTwoWeekHigh - snapshot.fiftyTwoWeekLow)
      : null;
  const epsRevisionPct30d =
    snapshot.epsCurrent != null && snapshot.eps30d
      ? snapshot.epsCurrent / snapshot.eps30d - 1
      : null;
  const epsRevisionPct90d =
    snapshot.epsCurrent != null && snapshot.eps90d
      ? snapshot.epsCurrent / snapshot.eps90d - 1
      : null;
  const revisionBreadth =
    snapshot.epsRevisionsUp30d != null && snapshot.epsRevisionsDown30d != null
      ? snapshot.epsRevisionsUp30d - snapshot.epsRevisionsDown30d
      : snapshot.epsRevisionsUp30d ?? null;
  const analystScore =
    snapshot.recommendationMean != null ? 5 - snapshot.recommendationMean : null;
  const upside =
    price && snapshot.targetMeanPrice ? snapshot.targetMeanPrice / price - 1 : null;

  return {
    ...snapshot,
    fcfYield,
    vsFiftyDay,
    vsTwoHundredDay,
    weekPosition,
    epsRevisionPct30d,
    epsRevisionPct90d,
    revisionBreadth,
    analystScore,
    upside,
  };
}

function displayMetric(value: number | null, format: MetricSpec["format"]): string {
  if (value == null || Number.isNaN(value)) return "—";
  if (format === "percent") {
    const pct = Math.abs(value) <= 5 ? value * 100 : value;
    const sign = pct > 0 ? "+" : "";
    return `${sign}${pct.toFixed(2)}%`;
  }
  if (format === "ratio") return `${value.toFixed(2)}x`;
  return value.toFixed(2);
}

function scoreFactor(
  stock: DerivedSnapshot,
  peers: DerivedSnapshot[],
  key: FactorKey,
): FactorScore {
  const spec = FACTOR_SPECS[key];
  const metrics: FactorMetric[] = spec.metrics.map((metric) => {
    const value = (stock[metric.key as keyof DerivedSnapshot] as number | null) ?? null;
    const peerValues = peers
      .map((peer) => peer[metric.key as keyof DerivedSnapshot] as number | null)
      .filter((item): item is number => item != null && Number.isFinite(item));
    return {
      label: metric.label,
      value,
      display: displayMetric(value, metric.format),
      higherIsBetter: metric.higherIsBetter,
      peerMedian: median(peerValues),
    };
  });

  const percentiles = spec.metrics
    .map((metric) => {
      const value = stock[metric.key as keyof DerivedSnapshot] as number | null;
      if (value == null || !Number.isFinite(value)) return null;
      const peerValues = peers
        .map((peer) => peer[metric.key as keyof DerivedSnapshot] as number | null)
        .filter((item): item is number => item != null && Number.isFinite(item));
      return percentileRank(value, peerValues, metric.higherIsBetter);
    })
    .filter((item): item is number => item != null);

  const percentile =
    percentiles.length > 0
      ? percentiles.reduce((sum, item) => sum + item, 0) / percentiles.length
      : null;
  const score = percentile == null ? null : 1 + percentile * 4;

  return {
    key,
    label: spec.label,
    grade: percentileToGrade(percentile),
    score,
    percentile,
    metrics,
  };
}

export function computeQuant(
  snapshot: StockSnapshot,
  universe: StockSnapshot[],
): QuantResult {
  const derived = derive(snapshot);
  const sectorPeers = universe
    .filter((item) => item.sector && item.sector === snapshot.sector)
    .map(derive);
  const peers =
    sectorPeers.length >= 6 ? sectorPeers : universe.map(derive);

  const factors = {
    value: scoreFactor(derived, peers, "value"),
    growth: scoreFactor(derived, peers, "growth"),
    profitability: scoreFactor(derived, peers, "profitability"),
    momentum: scoreFactor(derived, peers, "momentum"),
    epsRevisions: scoreFactor(derived, peers, "epsRevisions"),
  };

  let weightSum = 0;
  let weighted = 0;
  (Object.keys(FACTOR_WEIGHTS) as FactorKey[]).forEach((key) => {
    const score = factors[key].score;
    if (score == null) return;
    weighted += score * FACTOR_WEIGHTS[key];
    weightSum += FACTOR_WEIGHTS[key];
  });

  const score = weightSum > 0 ? weighted / weightSum : 3;

  return {
    rating: scoreToRating(score),
    score: Number(score.toFixed(2)),
    factors,
    peerCount: peers.length,
    sector: snapshot.sector || "Unknown",
  };
}

export function computeDividendGrades(
  snapshot: StockSnapshot,
  universe: StockSnapshot[],
): DividendGrades {
  const yieldValue = snapshot.dividendYield;
  if (yieldValue == null || yieldValue <= 0) {
    return {
      yieldGrade: null,
      safetyGrade: null,
      growthGrade: null,
      consistencyGrade: null,
      yield: yieldValue,
      payoutRatio: snapshot.payoutRatio,
      yearsPaid: null,
    };
  }

  const sectorYields = universe
    .filter((item) => item.sector === snapshot.sector)
    .map((item) => item.dividendYield)
    .filter((item): item is number => item != null && item > 0);
  const yieldPercentile = percentileRank(yieldValue, sectorYields, true);

  const payout = snapshot.payoutRatio;
  let safetyPercentile: number | null = null;
  if (payout != null) {
    if (payout < 0 || payout > 1.2) safetyPercentile = 0.05;
    else if (payout <= 0.4) safetyPercentile = 0.9;
    else if (payout <= 0.6) safetyPercentile = 0.7;
    else if (payout <= 0.8) safetyPercentile = 0.45;
    else safetyPercentile = 0.2;
    if (snapshot.freeCashflow != null && snapshot.freeCashflow > 0) {
      safetyPercentile = Math.min(1, safetyPercentile + 0.08);
    }
    if (snapshot.debtToEquity != null && snapshot.debtToEquity > 150) {
      safetyPercentile = Math.max(0, safetyPercentile - 0.15);
    }
  }

  const growthInputs = [snapshot.earningsGrowth, snapshot.revenueGrowth].filter(
    (item): item is number => item != null,
  );
  const growthAvg =
    growthInputs.length > 0
      ? growthInputs.reduce((sum, item) => sum + item, 0) / growthInputs.length
      : null;
  const growthPercentile =
    growthAvg == null
      ? null
      : growthAvg > 0.15
        ? 0.9
        : growthAvg > 0.08
          ? 0.75
          : growthAvg > 0.03
            ? 0.55
            : growthAvg > 0
              ? 0.4
              : 0.15;

  const consistency =
    snapshot.payoutRatio != null && snapshot.payoutRatio > 0 && snapshot.payoutRatio < 0.9
      ? 0.7
      : snapshot.dividendYield && snapshot.dividendYield > 0
        ? 0.45
        : null;

  return {
    yieldGrade: percentileToGrade(yieldPercentile),
    safetyGrade: percentileToGrade(safetyPercentile),
    growthGrade: percentileToGrade(growthPercentile),
    consistencyGrade: percentileToGrade(consistency),
    yield: yieldValue,
    payoutRatio: snapshot.payoutRatio,
    yearsPaid: null,
  };
}
