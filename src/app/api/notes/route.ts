import { jsonError, jsonOk, readJson } from "@/lib/http";
import { deleteNote, readStore, upsertNote } from "@/lib/store";
import { normalizeSymbol } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get("symbol");
    const store = await readStore();
    const notes = symbol
      ? store.notes.filter((n) => normalizeSymbol(n.symbol) === normalizeSymbol(symbol))
      : store.notes;
    return jsonOk({ notes });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load notes", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<{
      action: "save" | "delete";
      id?: string;
      symbol?: string;
      title?: string;
      body?: string;
    }>(request);

    if (body.action === "save") {
      if (!body.symbol) return jsonError("Symbol required");
      const note = await upsertNote({
        id: body.id,
        symbol: normalizeSymbol(body.symbol),
        title: body.title || "Note",
        body: body.body || "",
      });
      return jsonOk({ ok: true, note });
    }

    if (body.action === "delete") {
      if (!body.id) return jsonError("Note ID required");
      await deleteNote(body.id);
      return jsonOk({ ok: true });
    }

    return jsonError("Unknown action");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Note action failed", 500);
  }
}
