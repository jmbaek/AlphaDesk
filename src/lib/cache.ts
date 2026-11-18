import { promises as fs } from "node:fs";
import path from "node:path";

const CACHE_DIR = path.join(process.cwd(), "data", "cache");
const DEFAULT_TTL_MS = 30 * 60 * 1000;

interface CacheEnvelope<T> {
  savedAt: number;
  ttlMs: number;
  value: T;
}

async function ensureDir(): Promise<void> {
  await fs.mkdir(CACHE_DIR, { recursive: true });
}

function cachePath(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return path.join(CACHE_DIR, `${safe}.json`);
}

export async function readCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(cachePath(key), "utf8");
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > (parsed.ttlMs || DEFAULT_TTL_MS)) {
      return null;
    }
    return parsed.value;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    console.error(`Failed to read cache ${key}:`, error);
    return null;
  }
}

export async function writeCache<T>(
  key: string,
  value: T,
  ttlMs = DEFAULT_TTL_MS,
): Promise<void> {
  try {
    await ensureDir();
    const envelope: CacheEnvelope<T> = {
      savedAt: Date.now(),
      ttlMs,
      value,
    };
    const file = cachePath(key);
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(envelope));
    await fs.rename(tmp, file);
  } catch (error) {
    console.error(`Failed to write cache ${key}:`, error);
  }
}

export async function readCacheStaleOk<T>(key: string): Promise<{
  value: T | null;
  stale: boolean;
  savedAt: number | null;
}> {
  try {
    const raw = await fs.readFile(cachePath(key), "utf8");
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.savedAt !== "number") {
      return { value: null, stale: true, savedAt: null };
    }
    const stale = Date.now() - parsed.savedAt > (parsed.ttlMs || DEFAULT_TTL_MS);
    return { value: parsed.value, stale, savedAt: parsed.savedAt };
  } catch {
    return { value: null, stale: true, savedAt: null };
  }
}
