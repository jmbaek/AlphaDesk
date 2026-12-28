import { jsonError, jsonOk } from "@/lib/http";
import { searchSymbols } from "@/lib/yahoo";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") || "";
    if (!query.trim()) {
      return jsonOk({ results: [] });
    }
    const results = await searchSymbols(query);
    return jsonOk({ results });
  } catch (error) {
    console.error("GET /api/search error:", error);
    return jsonError(error instanceof Error ? error.message : "Search failed", 500);
  }
}
