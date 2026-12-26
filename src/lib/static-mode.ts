import { buildAnalystReport } from "@/lib/analyst";
import { normalizeSymbol, scoreToRating } from "@/lib/format";
import type { Note, PriceAlert, RankedStock, SavedScreen, ScreenerFilters } from "@/lib/types";

export const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

export function withBasePath(path: string): string {
  if (!path.startsWith("/")) return path;
  if (BASE_PATH && (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`))) {
    return path;
  }
  return `${BASE_PATH}${path}`;
}

const STORAGE_KEY = "alphadesk:static-store:v1";

interface BrowserStore {
  watchlists: Array<{ id: string; name: string; symbols: string[] }>;
  holdings: Array<{ id: string; symbol: string; shares: number; costBasis: number }>;
  notes: Note[];
  screens: SavedScreen[];
  alerts: PriceAlert[];
}

const DEFAULT_BROWSER_STORE: BrowserStore = {
  watchlists: [
    {
      id: "default",
      name: "Core",
      symbols: ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "BRK-B", "JPM", "UNH", "LLY"],
    },
  ],
  holdings: [],
  notes: [],
  screens: [],
  alerts: [],
};

function readBrowserStore(): BrowserStore {
  if (typeof window === "undefined") return structuredClone(DEFAULT_BROWSER_STORE);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_BROWSER_STORE);
    const parsed = JSON.parse(raw) as Partial<BrowserStore>;
    return {
      watchlists: parsed.watchlists?.length ? parsed.watchlists : DEFAULT_BROWSER_STORE.watchlists,
      holdings: Array.isArray(parsed.holdings) ? parsed.holdings : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      screens: Array.isArray(parsed.screens) ? parsed.screens : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
    };
  } catch {
    return structuredClone(DEFAULT_BROWSER_STORE);
  }
}

function writeBrowserStore(store: BrowserStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

const staticJsonCache = new Map<string, Promise<unknown>>();

async function loadStaticJson<T>(fileName: string): Promise<T> {
  const url = withBasePath(`/static-data/${fileName}`);
  let pending = staticJsonCache.get(url);
  if (!pending) {
    pending = fetch(url, { cache: "no-cache" }).then(async (res) => {
      if (!res.ok) {
        throw new Error(`Static data not found: ${fileName} (${res.status})`);
      }
      return res.json();
    });
    staticJsonCache.set(url, pending);
  }
  return (await pending) as T;
}

interface StaticScreenerPayload {
  stocks: RankedStock[];
  screens: SavedScreen[];
  warming: boolean;
  universe: number;
  target: number;
  updatedAt: string | null;
  snapshotFile: string | null;
}

function matchesClientFilters(stock: RankedStock, params: URLSearchParams): boolean {
  const query = (params.get("q") || params.get("query") || "").trim().toLowerCase();
  if (query) {
    const hay = `${stock.symbol} ${stock.name}`.toLowerCase();
    if (!hay.includes(query)) return false;
  }
  const sectorsParam = params.get("sectors");
  if (sectorsParam) {
    const sectors = sectorsParam.split(",").map((s) => s.trim()).filter(Boolean);
    if (sectors.length && !sectors.includes(stock.sector)) return false;
  }
  const ratingsParam = params.get("ratings");
  if (ratingsParam) {
    const ratings = ratingsParam.split(",").map((r) => r.trim()).filter(Boolean);
    if (ratings.length && !ratings.includes(stock.quant.rating)) return false;
  }
  const minDiv = params.get("minDividendYield");
  if (minDiv && Number.isFinite(Number(minDiv))) {
    if ((stock.dividendYield ?? 0) < Number(minDiv)) return false;
  }
  const maxPe = params.get("maxPe");
  if (maxPe && Number.isFinite(Number(maxPe))) {
    if (stock.pe != null && stock.pe > Number(maxPe)) return false;
  }
  const minVal = params.get("value") || params.get("minValueGrade");
  if (minVal) {
    const order = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
    const grade = stock.quant.factors.value?.grade;
    if (!grade || order.indexOf(grade) > order.indexOf(minVal)) return false;
  }
  return true;
}

export async function handleStaticApi<T>(urlStr: string, init?: RequestInit): Promise<T> {
  const url = new URL(urlStr, "http://localhost");
  const pathname = url.pathname;
  const method = (init?.method || "GET").toUpperCase();
  const body =
    typeof init?.body === "string" && init.body.trim()
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {};

  if (pathname === "/api/market") {
    return loadStaticJson<T>("market.json");
  }

  if (pathname === "/api/news") {
    return loadStaticJson<T>("news.json");
  }

  if (pathname === "/api/bond-etf") {
    return loadStaticJson<T>("bond-etf.json");
  }

  if (pathname === "/api/strategy") {
    const data = await loadStaticJson<Record<string, unknown>>("strategy.json");
    return { ...data, scanning: false } as T;
  }

  if (pathname === "/api/earnings") {
    if (url.searchParams.has("sparklines")) {
      return { sparklines: {} } as T;
    }
    return loadStaticJson<T>("earnings.json");
  }

  if (pathname === "/api/screener") {
    const store = readBrowserStore();
    if (method === "POST") {
      if (body.action === "save") {
        const screen: SavedScreen = {
          id: `screen-${Date.now()}`,
          name: String(body.name || "My screen"),
          filters: (body.filters as ScreenerFilters) || {},
        };
        store.screens.push(screen);
        writeBrowserStore(store);
        return { screen } as T;
      }
      if (body.action === "delete") {
        store.screens = store.screens.filter((s) => s.id !== body.id);
        writeBrowserStore(store);
        return { ok: true } as T;
      }
      return { ok: true } as T;
    }

    const base = await loadStaticJson<StaticScreenerPayload>("screener.json");
    const filtered = base.stocks.filter((s) => matchesClientFilters(s, url.searchParams));
    return {
      ...base,
      stocks: filtered,
      screens: store.screens,
      warming: false,
    } as T;
  }

  if (pathname === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const base = await loadStaticJson<StaticScreenerPayload>("screener.json");
    const results = base.stocks
      .filter(
        (s) =>
          s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q),
      )
      .slice(0, 8)
      .map((s) => ({
        symbol: s.symbol,
        name: s.name,
        type: s.quoteType || "EQUITY",
        exchange: s.exchange || "US",
      }));
    return { results } as T;
  }

  if (pathname === "/api/compare") {
    const raw = url.searchParams.get("symbols") || "";
    const symbols = raw
      .split(",")
      .map(normalizeSymbol)
      .filter(Boolean)
      .slice(0, 6);
    const base = await loadStaticJson<StaticScreenerPayload>("screener.json");
    const map = new Map(base.stocks.map((s) => [s.symbol, s]));
    const stocks = symbols.map((sym) => map.get(sym) ?? { symbol: sym, error: true });
    return { stocks } as T;
  }

  if (pathname === "/api/watchlist") {
    const store = readBrowserStore();
    if (method === "POST") {
      const targetId = String(body.watchlistId || store.watchlists[0]?.id || "default");
      const sym = normalizeSymbol(String(body.symbol || ""));
      const list = store.watchlists.find((w) => w.id === targetId) ?? store.watchlists[0];
      if (list && sym) {
        if (body.action === "add" && !list.symbols.includes(sym)) {
          list.symbols.push(sym);
        } else if (body.action === "remove") {
          list.symbols = list.symbols.filter((s) => s !== sym);
        }
        writeBrowserStore(store);
      }
      return { ok: true } as T;
    }

    const base = await loadStaticJson<StaticScreenerPayload>("screener.json");
    const map = new Map(base.stocks.map((s) => [s.symbol, s]));
    const lists = store.watchlists.map((w) => ({
      ...w,
      rows: w.symbols.map((sym) => {
        const s = map.get(sym);
        return {
          symbol: sym,
          name: s?.name ?? sym,
          price: s?.price ?? null,
          changePercent: s?.changePercent ?? null,
          sparkline: [],
          sparklineChange: null,
          quant: s?.quant ?? null,
          wallStreet: s?.wallStreet ?? null,
          pe: s?.pe ?? null,
          dividendYield: s?.dividendYield ?? null,
          sector: s?.sector ?? null,
        };
      }),
    }));
    return { lists } as T;
  }

  if (pathname === "/api/portfolio") {
    const store = readBrowserStore();
    if (method === "POST") {
      if (body.action === "add") {
        const symbol = normalizeSymbol(String(body.symbol || ""));
        const shares = Number(body.shares);
        const costBasis = Number(body.costBasis);
        if (!symbol || !Number.isFinite(shares) || shares <= 0 || !Number.isFinite(costBasis)) {
          throw new Error("Enter a valid ticker, positive shares, and cost basis.");
        }
        store.holdings.push({
          id: `lot-${Date.now()}`,
          symbol,
          shares,
          costBasis,
        });
        writeBrowserStore(store);
        return { ok: true } as T;
      }
      if (body.action === "delete") {
        store.holdings = store.holdings.filter((h) => h.id !== body.id);
        writeBrowserStore(store);
        return { ok: true } as T;
      }
      return { ok: true } as T;
    }

    const base = await loadStaticJson<StaticScreenerPayload>("screener.json");
    const map = new Map(base.stocks.map((s) => [s.symbol, s]));
    let totalMv = 0;
    let totalCost = 0;
    let weightedScoreSum = 0;
    let weightedScoreMv = 0;
    let covered = 0;
    const sectors: Record<string, number> = {};

    const prelim = store.holdings.map((h) => {
      const s = map.get(h.symbol);
      const price = s?.price ?? h.costBasis;
      const marketValue = price * h.shares;
      const cost = h.costBasis * h.shares;
      const pnl = marketValue - cost;
      const pnlPct = cost > 0 ? pnl / cost : null;
      totalMv += marketValue;
      totalCost += cost;
      const sector = s?.sector || "Other";
      sectors[sector] = (sectors[sector] ?? 0) + marketValue;
      if (s?.quant?.score != null) {
        weightedScoreSum += s.quant.score * marketValue;
        weightedScoreMv += marketValue;
        covered += 1;
      }
      return {
        id: h.id,
        symbol: h.symbol,
        name: s?.name ?? h.symbol,
        shares: h.shares,
        costBasis: h.costBasis,
        price,
        marketValue,
        pnl,
        pnlPct,
        weight: 0,
        sector,
        quant: s?.quant ?? null,
      };
    });

    const holdings = prelim.map((row) => ({
      ...row,
      weight: totalMv > 0 ? row.marketValue / totalMv : 0,
    }));
    const totalPnl = totalMv - totalCost;
    const healthScore = weightedScoreMv > 0 ? weightedScoreSum / weightedScoreMv : null;

    return {
      portfolio: { holdings },
      totals: {
        marketValue: totalMv,
        cost: totalCost,
        pnl: totalPnl,
        pnlPct: totalCost > 0 ? totalPnl / totalCost : null,
      },
      health: {
        score: healthScore,
        rating: healthScore != null ? scoreToRating(healthScore) : null,
        coverage: store.holdings.length ? covered / store.holdings.length : 0,
        count: store.holdings.length,
      },
      sectors,
    } as T;
  }

  if (pathname === "/api/notes") {
    const store = readBrowserStore();
    if (method === "POST") {
      if (body.action === "save") {
        const now = new Date().toISOString();
        const note: Note = {
          id: `note-${Date.now()}`,
          symbol: normalizeSymbol(String(body.symbol || "")),
          title: String(body.title || "Note"),
          body: String(body.body || ""),
          createdAt: now,
          updatedAt: now,
        };
        store.notes.unshift(note);
        writeBrowserStore(store);
        return { ok: true, note } as T;
      }
      if (body.action === "delete") {
        store.notes = store.notes.filter((n) => n.id !== body.id);
        writeBrowserStore(store);
        return { ok: true } as T;
      }
    }
    return { notes: store.notes } as T;
  }

  if (pathname.startsWith("/api/stock/")) {
    const sym = normalizeSymbol(decodeURIComponent(pathname.replace("/api/stock/", "")));
    if (url.searchParams.get("chartOnly") === "1") {
      return { points: [] } as T;
    }
    const base = await loadStaticJson<StaticScreenerPayload>("screener.json");
    const stock = base.stocks.find((s) => s.symbol === sym);
    if (!stock) {
      throw new Error(
        `${sym} is not in the static snapshot universe. Run Alpha Desk locally for live Yahoo Finance lookups on any ticker.`,
      );
    }
    const peers = base.stocks
      .filter((s) => s.sector === stock.sector && s.symbol !== stock.symbol)
      .slice(0, 8);
    const store = readBrowserStore();
    const isWatched = store.watchlists.some((w) => w.symbols.includes(sym));
    const notes = store.notes.filter((n) => n.symbol === sym);
    const alerts = store.alerts.filter((a) => a.symbol === sym);

    return {
      stock,
      peers,
      report: buildAnalystReport(stock, peers),
      earningsHistory: [],
      recommendationTrend: [],
      upgrades: [],
      officers: [],
      insiders: [],
      earningsTrend: [],
      chart: [],
      financials: [],
      news: [],
      isWatched,
      notes,
      alerts,
    } as T;
  }

  throw new Error(`Unsupported static endpoint: ${pathname}`);
}
