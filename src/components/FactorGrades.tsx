import type { QuantResult } from "@/lib/types";
import { GradeBadge } from "./RatingBadge";

export function FactorGrades({ quant }: { quant: QuantResult }) {
  const items = [
    quant.factors.value,
    quant.factors.growth,
    quant.factors.profitability,
    quant.factors.momentum,
    quant.factors.epsRevisions,
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {items.map((factor) => (
        <div key={factor.key} className="panel px-3 py-3">
          <div className="mb-2 text-[11px] uppercase tracking-[0.08em] muted">{factor.label}</div>
          <div className="flex items-end justify-between">
            <GradeBadge grade={factor.grade} />
            <div className="text-xs muted">
              {factor.score != null ? factor.score.toFixed(2) : "—"}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
