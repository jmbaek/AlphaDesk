import { promises as fs } from "node:fs";
import path from "node:path";
import type { RankedStock } from "./types";

const SNAPSHOT_DIR = path.join(process.cwd(), "data", "universe");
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

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function universeSnapshotStamp(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

async function ensureDir(): Promise<void> {
  await fs.mkdir(SNAPSHOT_DIR, { recursive: true });
}

function snapshotPath(fileName: string): string {
  return path.join(SNAPSHOT_DIR, fileName);
}

async function pruneOldSnapshots(): Promise<void> {
  const entries = await fs.readdir(SNAPSHOT_DIR);
  const files = entries
    .filter((name) => name.startsWith("universe-") && name.endsWith(".json"))
    .sort()
    .reverse();
  const extra = files.slice(KEEP_FILES);
  await Promise.all(
    extra.map(async (name) => {
      try {
        await fs.unlink(snapshotPath(name));
      } catch (error) {
        console.warn(`Could not remove old universe snapshot ${name}:`, error);
      }
    }),
  );
}

export async function saveUniverseSnapshot(stocks: RankedStock[], updatedAt = new Date().toISOString()): Promise<UniverseSnapshot> {
  await ensureDir();
  const fileName = `universe-${universeSnapshotStamp()}.json`;
  const payload: UniverseSnapshot = {
    stocks,
    updatedAt,
    fileName,
    count: stocks.length,
  };
  const tmp = `${snapshotPath(fileName)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(payload));
  await fs.rename(tmp, snapshotPath(fileName));

  const pointer: LatestPointer = {
    fileName,
    updatedAt,
    count: stocks.length,
  };
  const pointerTmp = `${snapshotPath(LATEST_POINTER)}.tmp`;
  await fs.writeFile(pointerTmp, JSON.stringify(pointer, null, 2));
  await fs.rename(pointerTmp, snapshotPath(LATEST_POINTER));

  await pruneOldSnapshots();
  return payload;
}

async function readSnapshotFile(fileName: string): Promise<UniverseSnapshot | null> {
  try {
    const raw = await fs.readFile(snapshotPath(fileName), "utf8");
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

export async function readLatestUniverseSnapshot(): Promise<UniverseSnapshot | null> {
  try {
    await ensureDir();
    const pointerRaw = await fs.readFile(snapshotPath(LATEST_POINTER), "utf8");
    const pointer = JSON.parse(pointerRaw) as LatestPointer;
    if (pointer?.fileName) {
      const fromPointer = await readSnapshotFile(pointer.fileName);
      if (fromPointer) return fromPointer;
    }
  } catch {
    // Fall through to directory scan.
  }

  try {
    const entries = await fs.readdir(SNAPSHOT_DIR);
    const newest = entries
      .filter((name) => name.startsWith("universe-") && name.endsWith(".json"))
      .sort()
      .at(-1);
    if (!newest) return null;
    return readSnapshotFile(newest);
  } catch {
    return null;
  }
}
