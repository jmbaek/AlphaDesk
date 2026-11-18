import type { QuantResult, RankedStock, StockSnapshot } from "./types";
import { formatPercent, formatPrice, formatRatio } from "./format";

function tone(rating: QuantResult["rating"]): string {
  if (rating === "Strong Buy" || rating === "Buy") return "constructive";
  if (rating === "Hold") return "balanced";
  return "cautious";
}

export function buildAnalystReport(stock: RankedStock, peers: StockSnapshot[]): string {
  const { quant, dividends, wallStreet, upside } = stock;
  const value = quant.factors.value;
  const growth = quant.factors.growth;
  const profitability = quant.factors.profitability;
  const momentum = quant.factors.momentum;
  const revisions = quant.factors.epsRevisions;
  const peerNames = peers
    .filter((peer) => peer.symbol !== stock.symbol)
    .slice(0, 4)
    .map((peer) => peer.symbol)
    .join(", ");

  const paragraphs = [
    `${stock.name} (${stock.symbol}) currently carries a Quant rating of ${quant.rating} (${quant.score.toFixed(2)} / 5.00). The model is ${tone(quant.rating)} overall, with the strongest factor at ${bestFactor(quant)} and the weakest at ${weakestFactor(quant)}. Grades are ranked against ${quant.peerCount} ${quant.sector.toLowerCase()} peers${peerNames ? `, including ${peerNames}` : ""}.`,
    `Valuation is graded ${value.grade ?? "N/A"}. The stock trades at ${formatRatio(stock.forwardPe)} forward earnings and ${formatRatio(stock.evEbitda)} EV/EBITDA, versus sector medians of ${formatRatio(value.metrics.find((m) => m.label === "Forward P/E")?.peerMedian)} and ${formatRatio(value.metrics.find((m) => m.label === "EV / EBITDA")?.peerMedian)}. ${valueComment(value.grade)}.`,
    `Growth is ${growth.grade ?? "N/A"} with revenue growth of ${formatPercent(stock.revenueGrowth)} and earnings growth of ${formatPercent(stock.earningsGrowth)}. Profitability is ${profitability.grade ?? "N/A"} (ROE ${formatPercent(stock.roe)}, operating margin ${formatPercent(stock.operatingMargin)}). Momentum is ${momentum.grade ?? "N/A"} on a ${formatPercent(stock.weekChange)} 52-week move.`,
    wallStreet
      ? `Wall Street consensus is ${wallStreet} from ${stock.numberOfAnalysts ?? 0} analysts, with a mean target of ${formatPrice(stock.targetMeanPrice)} (${formatPercent(upside)} implied). EPS revisions score ${revisions.grade ?? "N/A"}.`
      : `Sell-side coverage is thin. Treat the Quant view as the primary signal until more estimates are available.`,
  ];

  if (dividends.yield && dividends.yield > 0) {
    paragraphs.push(
      `Dividend profile: yield ${formatPercent(dividends.yield)} with payout ${formatPercent(dividends.payoutRatio)}. Grades — yield ${dividends.yieldGrade ?? "—"}, safety ${dividends.safetyGrade ?? "—"}, growth ${dividends.growthGrade ?? "—"}.`,
    );
  }

  paragraphs.push(
    `This is a personal research memo generated from public Yahoo Finance data, not a recommendation. Re-check filings, liquidity, and position size before acting.`,
  );

  return paragraphs.join("\n\n");
}

function bestFactor(quant: QuantResult): string {
  const ranked = Object.values(quant.factors).sort(
    (a, b) => (b.score ?? 0) - (a.score ?? 0),
  )[0];
  return `${ranked.label} (${ranked.grade ?? "n/a"})`;
}

function weakestFactor(quant: QuantResult): string {
  const ranked = Object.values(quant.factors).sort(
    (a, b) => (a.score ?? 99) - (b.score ?? 99),
  )[0];
  return `${ranked.label} (${ranked.grade ?? "n/a"})`;
}

function valueComment(grade: QuantResult["factors"]["value"]["grade"]): string {
  if (!grade) return "Valuation is inconclusive on the available multiples";
  if (grade.startsWith("A") || grade.startsWith("B")) {
    return "That is inexpensive versus the peer set";
  }
  if (grade.startsWith("C")) {
    return "The multiple looks roughly in line with the sector";
  }
  return "The stock screens expensive versus sector peers, so the thesis needs growth or quality to compensate";
}
