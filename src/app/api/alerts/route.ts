import { jsonError, jsonOk, readJson } from "@/lib/http";
import { addAlert, deleteAlert, markAlertTriggered, readStore } from "@/lib/store";
import { normalizeSymbol } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get("symbol");
    const store = await readStore();
    const alerts = symbol
      ? store.alerts.filter((a) => normalizeSymbol(a.symbol) === normalizeSymbol(symbol))
      : store.alerts;
    return jsonOk({ alerts });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load alerts", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<{
      action: "add" | "delete" | "trigger";
      id?: string;
      symbol?: string;
      targetPrice?: number | string;
      direction?: "above" | "below";
    }>(request);

    if (body.action === "add") {
      if (!body.symbol || body.targetPrice == null || !body.direction) {
        return jsonError("Symbol, targetPrice, and direction are required");
      }
      const alert = await addAlert({
        symbol: normalizeSymbol(body.symbol),
        kind: "price",
        value: Number(body.targetPrice),
        direction: body.direction,
      });
      return jsonOk({ ok: true, alert });
    }

    if (body.action === "delete") {
      if (!body.id) return jsonError("Alert ID required");
      await deleteAlert(body.id);
      return jsonOk({ ok: true });
    }

    if (body.action === "trigger") {
      if (!body.id) return jsonError("Alert ID required");
      const alert = await markAlertTriggered(body.id);
      return jsonOk({ ok: true, alert });
    }

    return jsonError("Unknown action");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Alert action failed", 500);
  }
}
