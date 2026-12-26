import { handleStaticApi, IS_STATIC } from "@/lib/static-mode";

export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 30000): Promise<T> {
  if (IS_STATIC && url.startsWith("/api/")) {
    return handleStaticApi<T>(url, init);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      ...init,
      signal: controller.signal,
    });
    const text = await response.text();
    let payload: (T & { error?: string }) | null = null;
    try {
      payload = text ? (JSON.parse(text) as T & { error?: string }) : null;
    } catch {
      // Body is not valid JSON (e.g., HTML 404/500 error page)
    }

    if (!response.ok) {
      throw new Error(
        payload?.error ||
          `Request failed (${response.status}${response.statusText ? `: ${response.statusText}` : ""})`,
      );
    }
    if (payload === null) {
      throw new Error("No data received from server.");
    }
    return payload;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Timed out waiting for market data. Refresh and try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiPost<T = Record<string, unknown>>(
  url: string,
  body: Record<string, unknown>,
): Promise<T> {
  return fetchJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
