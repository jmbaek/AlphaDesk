export type SortDir = "asc" | "desc";

const GRADE_SCORE: Record<string, number> = {
  "A+": 13,
  A: 12,
  "A-": 11,
  "B+": 10,
  B: 9,
  "B-": 8,
  "C+": 7,
  C: 6,
  "C-": 5,
  "D+": 4,
  D: 3,
  "D-": 2,
  F: 1,
};

const RATING_SCORE: Record<string, number> = {
  "Strong Buy": 5,
  Buy: 4,
  Hold: 3,
  Sell: 2,
  "Strong Sell": 1,
};

export function valueAt(row: unknown, path: string): unknown {
  return path.split(".").reduce((current: unknown, key) => {
    if (current == null || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, row);
}

function toSortable(value: unknown): { n?: number; s?: string; empty: boolean } {
  if (value == null || value === "") return { empty: true };
  if (typeof value === "number") {
    return Number.isFinite(value) ? { n: value, empty: false } : { empty: true };
  }
  if (typeof value === "boolean") return { n: value ? 1 : 0, empty: false };
  if (typeof value === "string") {
    const grade = GRADE_SCORE[value];
    if (grade != null) return { n: grade, empty: false };
    const rating = RATING_SCORE[value];
    if (rating != null) return { n: rating, empty: false };
    const numeric = Number(value.replace(/[$,%]/g, ""));
    if (value.trim() !== "" && Number.isFinite(numeric) && /[\d.]/.test(value)) {
      return { n: numeric, empty: false };
    }
    const timestamp = Date.parse(value);
    if (!Number.isNaN(timestamp) && /\d{4}-\d{2}-\d{2}/.test(value)) {
      return { n: timestamp, empty: false };
    }
    return { s: value.toLowerCase(), empty: false };
  }
  return { s: String(value).toLowerCase(), empty: false };
}

export function sortRows<T>(rows: T[], path: string, dir: SortDir): T[] {
  if (!path) return rows;
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = toSortable(valueAt(left, path));
    const b = toSortable(valueAt(right, path));
    if (a.empty && b.empty) return 0;
    if (a.empty) return 1;
    if (b.empty) return -1;
    if (a.n != null && b.n != null) return (a.n - b.n) * sign;
    if (a.n != null) return -1 * sign;
    if (b.n != null) return 1 * sign;
    return (a.s ?? "").localeCompare(b.s ?? "") * sign;
  });
}
