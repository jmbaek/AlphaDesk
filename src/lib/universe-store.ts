import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RankedStock } from "./types";

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const BUNDLED_SNAPSHOT_DIR = path.join(process.cwd(), "data", "universe");
const WRITABLE_SNAPSHOT_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), "alpha-desk", "universe")
  : BUNDLED_SNAPSHOT_DIR;
const LATEST_POINTER = "latest.json";
const KEEP_FILES = 14;

export interface UniverseSnapshot {
  stocks: RankedStock[];
  updatedAt: string;
  fileName: string;
  count: number;
}

interface LatestPointer {
  fileName: string;
  updatedAt: string;
  count: number;
}

let cachedBundledSnapshot: UniverseSnapshot | null = null;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function universeSnapshotStamp(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

function snapshotPath(fileName: string, dir = WRITABLE_SNAPSHOT_DIR): string {
  return path.join(dir, fileName);
}

async function pruneOldSnapshots(dir: string): Promise<void> {
  const entries = await fs.readdir(dir);
  const files = entries
    .filter((name) => name.startsWith("universe-") && name.endsWith(".json"))
    .sort()
    .reverse();
  const extra = files.slice(KEEP_FILES);
  await Promise.all(
    extra.map(async (name) => {
      try {
        await fs.unlink(snapshotPath(name, dir));
      } catch (error) {
        console.warn(`Could not remove old universe snapshot ${name}:`, error);
      }
    }),
  );
}

export async function saveUniverseSnapshot(
  stocks: RankedStock[],
  updatedAt = new Date().toISOString(),
): Promise<UniverseSnapshot> {
  await ensureDir(WRITABLE_SNAPSHOT_DIR);
  const fileName = `universe-${universeSnapshotStamp()}.json`;
  const payload: UniverseSnapshot = {
    stocks,
    updatedAt,
    fileName,
    count: stocks.length,
  };
  const tmp = `${snapshotPath(fileName, WRITABLE_SNAPSHOT_DIR)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(payload));
  await fs.rename(tmp, snapshotPath(fileName, WRITABLE_SNAPSHOT_DIR));

  const pointer: LatestPointer = {
    fileName,
    updatedAt,
    count: stocks.length,
  };
  const pointerTmp = `${snapshotPath(LATEST_POINTER, WRITABLE_SNAPSHOT_DIR)}.tmp`;
  await fs.writeFile(pointerTmp, JSON.stringify(pointer, null, 2));
  await fs.rename(pointerTmp, snapshotPath(LATEST_POINTER, WRITABLE_SNAPSHOT_DIR));

  await pruneOldSnapshots(WRITABLE_SNAPSHOT_DIR);
  cachedBundledSnapshot = payload;
  return payload;
}

async function readSnapshotFile(dir: string, fileName: string): Promise<UniverseSnapshot | null> {
  try {
    const raw = await fs.readFile(snapshotPath(fileName, dir), "utf8");
    const parsed = JSON.parse(raw) as UniverseSnapshot;
    if (!parsed?.stocks?.length) return null;
    return {
      stocks: parsed.stocks,
      updatedAt: parsed.updatedAt,
      fileName: parsed.fileName || fileName,
      count: parsed.count ?? parsed.stocks.length,
    };
  } catch {
    return null;
  }
}

async function readLatestFromDir(dir: string): Promise<UniverseSnapshot | null> {
  try {
    const pointerRaw = await fs.readFile(snapshotPath(LATEST_POINTER, dir), "utf8");
    const pointer = JSON.parse(pointerRaw) as LatestPointer;
    if (pointer?.fileName) {
      const fromPointer = await readSnapshotFile(dir, pointer.fileName);
      if (fromPointer) return fromPointer;
    }
  } catch {
    // Fall through to directory scan.
  }

  try {
    const entries = await fs.readdir(dir);
    const newest = entries
      .filter((name) => name.startsWith("universe-") && name.endsWith(".json"))
      .sort()
      .at(-1);
    if (!newest) return null;
    return readSnapshotFile(dir, newest);
  } catch {
    return null;
  }
}

export async function readLatestUniverseSnapshot(): Promise<UniverseSnapshot | null> {
  const fromWritable = await readLatestFromDir(WRITABLE_SNAPSHOT_DIR);
  if (fromWritable) return fromWritable;

  if (WRITABLE_SNAPSHOT_DIR !== BUNDLED_SNAPSHOT_DIR) {
    if (cachedBundledSnapshot) return cachedBundledSnapshot;
    const fromBundled = await readLatestFromDir(BUNDLED_SNAPSHOT_DIR);
    if (fromBundled) {
      cachedBundledSnapshot = fromBundled;
      return fromBundled;
    }
  }

  return null;
}
