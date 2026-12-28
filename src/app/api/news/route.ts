import { NextResponse } from "next/server";
import { fetchSectorNews } from "@/lib/news";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const force =
      searchParams.get("force") === "true" ||
      searchParams.get("refresh") === "1" ||
      searchParams.get("refresh") === "true";

    const data = await fetchSectorNews(force);
    return NextResponse.json(data);
  } catch (error) {
    console.error("News API error:", error);
    const message =
      error instanceof Error ? error.message : "Failed to load sector news";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
