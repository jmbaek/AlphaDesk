import { StockDetailView } from "@/components/StockDetailView";

export default async function StockPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = await params;
  return <StockDetailView symbol={symbol} />;
}
