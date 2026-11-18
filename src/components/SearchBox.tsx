"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchJson } from "@/lib/fetch-json";

interface SearchHit {
  symbol: string;
  name: string;
  type: string;
  exchange: string;
}

export function SearchBox() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim()) {
      setHits([]);
      return;
    }
    const handle = window.setTimeout(async () => {
      try {
        const data = await fetchJson<{ results: SearchHit[] }>(
          `/api/search?q=${encodeURIComponent(query)}`,
        );
        setHits(data.results);
        setError(null);
        setOpen(true);
      } catch {
        setError("Search unavailable");
      }
    }, 220);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, []);

  function go(symbol: string) {
    setQuery("");
    setHits([]);
    setOpen(false);
    router.push(`/stock/${encodeURIComponent(symbol)}`);
  }

  return (
    <div ref={boxRef} className="relative">
      <input
        className="w-full rounded-sm border border-[#34506d] bg-[#0c1b2c] px-3 py-2 text-sm text-[#f4efe6] placeholder:text-[#8ea0b3]"
        placeholder="Search ticker or company"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => hits.length && setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && query.trim()) {
            go(query.trim().toUpperCase());
          }
        }}
      />
      {open && (hits.length > 0 || error) && (
        <div className="absolute right-0 z-40 mt-1 w-full min-w-[280px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] shadow-none">
          {error && <div className="px-3 py-2 text-sm text-[var(--down)]">{error}</div>}
          {hits.map((hit) => (
            <button
              key={`${hit.symbol}-${hit.exchange}`}
              className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-[#f7f1e6]"
              onClick={() => go(hit.symbol)}
              type="button"
            >
              <span>
                <span className="ticker mr-2">{hit.symbol}</span>
                <span className="text-sm">{hit.name}</span>
              </span>
              <span className="text-[11px] muted">{hit.exchange || hit.type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
