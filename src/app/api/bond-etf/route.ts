import { normalizeSymbol } from "@/lib/format";
import { jsonError, jsonOk } from "@/lib/http";
import { liveQuoteFields, type QuoteLike } from "@/lib/live-quotes";
import { loadSparklines, sparklineChange, sparklineForRow } from "@/lib/sparkline";
import { getQuotes } from "@/lib/yahoo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BOND_ETF_SYMBOLS = [
  "BND",
  "FBND",
  "VGIT",
  "VCIT",
  "SCHP",
  "VMBS",
  "VTEB",
  "BNDX",
  "JAAA",
  "USHY",
];

const TREASURY_SYMBOLS = ["^IRX", "^FVX", "^TNX", "^TYX"];

export interface BondLiveQuote {
  symbol: string;
  price: number | null;
  changePercent: number | null;
  sparkline: number[];
  sparklineChange: number | null;
}

export interface TreasuryRate {
  symbol: string;
  label: string;
  yieldPct: number | null;
  changePercent: number | null;
}

const TREASURY_LABELS: Record<string, string> = {
  "^IRX": "3-Month T-Bill",
  "^FVX": "5-Year Treasury",
  "^TNX": "10-Year Treasury",
  "^TYX": "30-Year Treasury",
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get("refresh") === "1";
    const [quotes, sparklines] = await Promise.all([
      getQuotes([...BOND_ETF_SYMBOLS, ...TREASURY_SYMBOLS], refresh),
      loadSparklines(BOND_ETF_SYMBOLS, refresh),
    ]);

    const quoteMap = new Map(quotes.map((q) => [normalizeSymbol(q.symbol), q]));

    const etfs: Record<string, BondLiveQuote> = {};
    for (const sym of BOND_ETF_SYMBOLS) {
      const q = quoteMap.get(sym);
      const live = q ? liveQuoteFields(q as QuoteLike) : null;
      const sparkline = sparklineForRow(sparklines.get(sym), live?.price);
      etfs[sym] = {
        symbol: sym,
        price: live?.price ?? null,
        changePercent: live?.changePercent ?? null,
        sparkline,
        sparklineChange: sparklineChange(sparkline),
      };
    }

    const treasuries: TreasuryRate[] = TREASURY_SYMBOLS.map((sym) => {
      const q = quoteMap.get(sym);
      const live = q ? liveQuoteFields(q as QuoteLike) : null;
      return {
        symbol: sym,
        label: TREASURY_LABELS[sym] ?? sym,
        yieldPct: live?.price ?? null,
        changePercent: live?.changePercent ?? null,
      };
    });

    return jsonOk({
      etfs,
      treasuries,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/bond-etf error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Failed to load live Bond ETF market data",
      500,
    );
  }
}
