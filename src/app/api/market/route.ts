import { jsonError, jsonOk } from "@/lib/http";
import { getMarketPayload } from "@/lib/market";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getMarketPayload();
    return jsonOk(data);
  } catch (error) {
    console.error("GET /api/market error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Failed to load market data",
      500,
    );
  }
}
