import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AppStore, Holding, Note, PriceAlert, SavedScreen, ScreenerFilters } from "./types";
import { DEFAULT_WATCHLIST } from "./universe";

const STORE_PATH = path.join(process.cwd(), "data", "store.json");

const EMPTY_STORE: AppStore = {
  watchlists: [{ id: "default", name: "Core", symbols: DEFAULT_WATCHLIST }],
  portfolios: [{ id: "default", name: "Personal", holdings: [] }],
  notes: [],
  screens: [],
  alerts: [],
};

let queue: Promise<unknown> = Promise.resolve();

async function ensureStoreFile(): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  try {
    await fs.access(STORE_PATH);
  } catch {
    await fs.writeFile(STORE_PATH, JSON.stringify(EMPTY_STORE, null, 2));
  }
}

export async function readStore(): Promise<AppStore> {
  await ensureStoreFile();
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as AppStore;
    return {
      watchlists: parsed.watchlists?.length ? parsed.watchlists : EMPTY_STORE.watchlists,
      portfolios: parsed.portfolios?.length ? parsed.portfolios : EMPTY_STORE.portfolios,
      notes: parsed.notes ?? [],
      screens: parsed.screens ?? [],
      alerts: parsed.alerts ?? [],
    };
  } catch (error) {
    console.error("Failed to read store, recreating:", error);
    await fs.writeFile(STORE_PATH, JSON.stringify(EMPTY_STORE, null, 2));
    return structuredClone(EMPTY_STORE);
  }
}

async function writeStore(store: AppStore): Promise<void> {
  const tmp = `${STORE_PATH}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2));
  await fs.rename(tmp, STORE_PATH);
}

function mutate<T>(fn: (store: AppStore) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const store = await readStore();
    const result = await fn(store);
    await writeStore(store);
    return result;
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function addToWatchlist(symbol: string, watchlistId = "default") {
  return mutate((store) => {
    const list =
      store.watchlists.find((item) => item.id === watchlistId) ?? store.watchlists[0];
    if (!list.symbols.includes(symbol)) {
      list.symbols.push(symbol);
    }
    return list;
  });
}

export async function removeFromWatchlist(symbol: string, watchlistId = "default") {
  return mutate((store) => {
    const list =
      store.watchlists.find((item) => item.id === watchlistId) ?? store.watchlists[0];
    list.symbols = list.symbols.filter((item) => item !== symbol);
    return list;
  });
}

export async function createWatchlist(name: string) {
  return mutate((store) => {
    const list = { id: randomUUID(), name: name.trim() || "Watchlist", symbols: [] };
    store.watchlists.push(list);
    return list;
  });
}

export async function addHolding(input: Omit<Holding, "id">) {
  return mutate((store) => {
    const portfolio = store.portfolios[0];
    const holding: Holding = { ...input, id: randomUUID() };
    portfolio.holdings.push(holding);
    return holding;
  });
}

export async function updateHolding(id: string, patch: Partial<Holding>) {
  return mutate((store) => {
    const holding = store.portfolios[0].holdings.find((item) => item.id === id);
    if (!holding) {
      throw new Error("Holding not found");
    }
    Object.assign(holding, patch);
    return holding;
  });
}

export async function deleteHolding(id: string) {
  return mutate((store) => {
    const portfolio = store.portfolios[0];
    portfolio.holdings = portfolio.holdings.filter((item) => item.id !== id);
    return { ok: true };
  });
}

export async function upsertNote(input: { id?: string; symbol: string; title: string; body: string }) {
  return mutate((store) => {
    const now = new Date().toISOString();
    if (input.id) {
      const existing = store.notes.find((note) => note.id === input.id);
      if (!existing) throw new Error("Note not found");
      existing.title = input.title;
      existing.body = input.body;
      existing.updatedAt = now;
      return existing;
    }
    const note: Note = {
      id: randomUUID(),
      symbol: input.symbol,
      title: input.title,
      body: input.body,
      createdAt: now,
      updatedAt: now,
    };
    store.notes.unshift(note);
    return note;
  });
}

export async function deleteNote(id: string) {
  return mutate((store) => {
    store.notes = store.notes.filter((note) => note.id !== id);
    return { ok: true };
  });
}

export async function saveScreen(name: string, filters: ScreenerFilters) {
  return mutate((store) => {
    const screen: SavedScreen = { id: randomUUID(), name, filters };
    store.screens.push(screen);
    return screen;
  });
}

export async function deleteScreen(id: string) {
  return mutate((store) => {
    store.screens = store.screens.filter((screen) => screen.id !== id);
    return { ok: true };
  });
}

export async function addAlert(alert: Omit<PriceAlert, "id" | "createdAt" | "triggeredAt">) {
  return mutate((store) => {
    const next: PriceAlert = {
      ...alert,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      triggeredAt: null,
    };
    store.alerts.push(next);
    return next;
  });
}

export async function deleteAlert(id: string) {
  return mutate((store) => {
    store.alerts = store.alerts.filter((alert) => alert.id !== id);
    return { ok: true };
  });
}

export async function markAlertTriggered(id: string) {
  return mutate((store) => {
    const alert = store.alerts.find((item) => item.id === id);
    if (alert && !alert.triggeredAt) {
      alert.triggeredAt = new Date().toISOString();
    }
    return alert ?? null;
  });
}
