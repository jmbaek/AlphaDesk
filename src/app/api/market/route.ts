import { jsonError, jsonOk } from "@/lib/http";
import { getMarketPayload } from "@/lib/market";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get("refresh") === "1" || searchParams.get("force") === "1";
    const data = await getMarketPayload(refresh);
    return jsonOk(data);
  } catch (error) {
    console.error("GET /api/market error:", error);
    return jsonError(
      error instanceof Error ? error.message : "Failed to load market data",
      500,
    );
  }
}
