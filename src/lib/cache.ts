import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const LOCAL_CACHE_DIR = path.join(process.cwd(), "data", "cache");
const TMP_CACHE_DIR = path.join(os.tmpdir(), "alpha-desk-cache");
const CACHE_DIR = IS_SERVERLESS ? TMP_CACHE_DIR : LOCAL_CACHE_DIR;
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const MAX_MEMORY_ENTRIES = 1500;

interface CacheEnvelope<T> {
  savedAt: number;
  ttlMs: number;
  value: T;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();

function setMemory<T>(key: string, envelope: CacheEnvelope<T>): void {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, envelope as CacheEnvelope<unknown>);
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

function cachePath(key: string, dir = CACHE_DIR): string {
  const safe = key.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return path.join(dir, `${safe}.json`);
}

async function readDiskEnvelope<T>(key: string): Promise<CacheEnvelope<T> | null> {
  const dirs = IS_SERVERLESS ? [TMP_CACHE_DIR] : [LOCAL_CACHE_DIR];
  for (const dir of dirs) {
    try {
      const raw = await fs.readFile(cachePath(key, dir), "utf8");
      const parsed = JSON.parse(raw) as CacheEnvelope<T>;
      if (parsed && typeof parsed.savedAt === "number") {
        setMemory(key, parsed);
        return parsed;
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        console.error(`Failed to read cache ${key}:`, error);
      }
    }
  }
  return null;
}

export async function readCache<T>(key: string): Promise<T | null> {
  const mem = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (mem) {
    if (Date.now() - mem.savedAt <= (mem.ttlMs || DEFAULT_TTL_MS)) {
      return mem.value;
    }
    return null;
  }

  const parsed = await readDiskEnvelope<T>(key);
  if (!parsed) return null;
  if (Date.now() - parsed.savedAt > (parsed.ttlMs || DEFAULT_TTL_MS)) {
    return null;
  }
  return parsed.value;
}

export async function writeCache<T>(
  key: string,
  value: T,
  ttlMs = DEFAULT_TTL_MS,
): Promise<void> {
  const envelope: CacheEnvelope<T> = {
    savedAt: Date.now(),
    ttlMs,
    value,
  };
  setMemory(key, envelope);

  try {
    await ensureDir(CACHE_DIR);
    const file = cachePath(key, CACHE_DIR);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(envelope));
    await fs.rename(tmp, file);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EROFS" || code === "EACCES") {
      try {
        await ensureDir(TMP_CACHE_DIR);
        const file = cachePath(key, TMP_CACHE_DIR);
        const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(envelope));
        await fs.rename(tmp, file);
        return;
      } catch {
        // Memory cache already updated; ignore tmp write error
        return;
      }
    }
    console.error(`Failed to write cache ${key}:`, error);
  }
}

export async function readCacheStaleOk<T>(key: string): Promise<{
  value: T | null;
  stale: boolean;
  savedAt: number | null;
}> {
  const mem = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (mem) {
    const stale = Date.now() - mem.savedAt > (mem.ttlMs || DEFAULT_TTL_MS);
    return { value: mem.value, stale, savedAt: mem.savedAt };
  }

  const parsed = await readDiskEnvelope<T>(key);
  if (!parsed) {
    return { value: null, stale: true, savedAt: null };
  }
  const stale = Date.now() - parsed.savedAt > (parsed.ttlMs || DEFAULT_TTL_MS);
  return { value: parsed.value, stale, savedAt: parsed.savedAt };
}
