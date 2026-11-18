import { formatPercent, returnFromPrices } from "@/lib/format";

export function Sparkline({
  values,
  width = 88,
  height = 28,
}: {
  values: number[] | null | undefined;
  width?: number;
  height?: number;
}) {
  if (!values || values.length < 2) {
    return <span className="muted">—</span>;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const padX = 1;
  const padY = 2;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const change = returnFromPrices(values[values.length - 1], values[0]);
  const up = (change ?? 0) >= 0;
  const stroke = up ? "var(--up)" : "var(--down)";
  const points = values
    .map((value, index) => {
      const x = padX + (index / (values.length - 1)) * innerW;
      const y = padY + (1 - (value - min) / span) * innerH;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  return (
    <svg
      className="sparkline"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`3-month trend ${formatPercent(change)}`}
    >
      <title>{`3-month trend ${formatPercent(change)}`}</title>
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}