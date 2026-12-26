import { StockDetailView } from "@/components/StockDetailView";
import { universeSymbols } from "@/lib/universe";

const EXTRA_SYMBOLS = [
  "SPY",
  "QQQ",
  "IWM",
  "DIA",
  "SMH",
  "XLK",
  "XLF",
  "XLE",
  "XLV",
  "XLI",
  "XLC",
  "XLY",
  "XLP",
  "XLU",
  "XLB",
  "XLRE",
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
  "VOO",
  "VTI",
  "QQQM",
  "VGT",
  "SCHD",
];

export function generateStaticParams() {
  const unique = new Set<string>([...universeSymbols(), ...EXTRA_SYMBOLS]);
  return [...unique].map((symbol) => ({ symbol }));
}

export default async function StockPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = await params;
  return <StockDetailView symbol={symbol} />;
}
