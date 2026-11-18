import { MarketTables } from "@/components/MarketTables";
import { SectorHeatmap } from "@/components/SectorHeatmap";
import { formatDateTime, formatPercent, formatPrice, signedClass } from "@/lib/format";
import { getMarketPayload } from "@/lib/market";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  let data: Awaited<ReturnType<typeof getMarketPayload>>;
  try {
    data = await getMarketPayload();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load market data";
    return <div className="mx-auto max-w-[1320px] px-6 py-10 text-[var(--down)]">{message}</div>;
  }

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl">Market</h1>
          <p className="mt-1 text-sm muted">
            Local research desk with Quant ratings, dividend grades, and your own notes.
            {data.universeUpdatedAt
              ? ` Quant lists as of ${formatDateTime(data.universeUpdatedAt)}.`
              : ""}
          </p>
        </div>
        {!data.universeReady && (
          <div className="text-sm text-[var(--hold)]">
            No daily Quant snapshot yet. The 7:00 AM job writes one to data/universe/.
          </div>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {data.indices.map((item) => (
          <div key={item.symbol} className="panel px-3 py-3">
            <div className="text-[11px] uppercase tracking-[0.08em] muted">{item.name}</div>
            <div className="mt-1 text-lg font-semibold">{formatPrice(item.price)}</div>
            <div className={`text-sm ${signedClass(item.changePercent)}`}>
              {formatPercent(item.changePercent)}
            </div>
          </div>
        ))}
      </div>

      <SectorHeatmap data={data.heatmap} />
      <div className="mt-6">
        <MarketTables
          topQuant={data.topQuant}
          watchlist={data.watchlist}
          gainers={data.gainers}
          losers={data.losers}
          actives={data.actives}
          topValue={data.topValue}
          topDividend={data.topDividend}
        />
      </div>
    </div>
  );
}
