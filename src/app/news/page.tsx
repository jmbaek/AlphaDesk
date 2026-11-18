"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { fetchJson } from "@/lib/fetch-json";
import { formatRelativeTime, signedClass } from "@/lib/format";
import {
  LEFT_SECTORS,
  RIGHT_SECTORS,
  type NewsArticle,
  type NewsPayload,
  type SectorNewsData,
} from "@/lib/news-types";

function NewsThumb({ src, alt }: { src: string | null; alt: string }) {
  const [error, setError] = useState(false);

  if (!src || error) {
    return (
      <div className="w-14 h-14 shrink-0 rounded-xs bg-[#ece6da] flex items-center justify-center text-[#9c9486]">
        <svg
          className="w-6 h-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 0 1-2.25 2.25M16.5 7.5V18a2.25 2.25 0 0 0 2.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 0 0 2.25 2.25h13.5M6 7.5h3v3H6v-3Z"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={56}
      height={56}
      loading="lazy"
      onError={() => setError(true)}
      className="w-14 h-14 shrink-0 rounded-xs object-cover bg-[#ece6da]"
    />
  );
}

function ArticleRow({ article }: { article: NewsArticle }) {
  if (!article.thumbnail) return null;
  const isHighlighted = article.isWatchlist || article.isPortfolio;

  return (
    <div
      className={`flex items-start gap-3 py-2.5 transition-colors ${
        isHighlighted ? "bg-[#fffcf4] -mx-2 px-2 rounded-xs" : ""
      }`}
    >
      <NewsThumb src={article.thumbnail} alt="" />
      <div className="min-w-0 flex-1">
        <a
          href={article.link || `https://finance.yahoo.com/news/`}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-[13.5px] font-semibold leading-snug text-[#1c1915] hover:text-[var(--accent)] transition-colors line-clamp-2"
        >
          {article.title}
        </a>

        {(article.isPortfolio ||
          article.isWatchlist ||
          article.symbols.length > 0) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {article.isPortfolio && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold tracking-wider uppercase bg-[#1b7a4e] text-white">
                PORTFOLIO
              </span>
            )}
            {article.isWatchlist && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold tracking-wider uppercase bg-[#efe0b4] text-[#6b4f00] border border-[#d8c58f]">
                WATCHLIST
              </span>
            )}
            {article.symbols.map((sym) => (
              <Link
                key={sym}
                href={`/stock/${encodeURIComponent(sym)}`}
                className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold tracking-wider uppercase bg-[#ece6da] hover:bg-[#ddd4c4] text-[#1c1915] transition-colors"
                title={`View ${sym} profile`}
              >
                {sym}
              </Link>
            ))}
          </div>
        )}

        <div className="mt-1 text-[11px] text-[var(--muted)]">
          {article.publisher}
          {article.publishedAt ? ` · ${formatRelativeTime(article.publishedAt)}` : ""}
        </div>
      </div>
    </div>
  );
}

function SectorCard({ data }: { data?: SectorNewsData }) {
  if (!data) return null;

  return (
    <section className="panel p-5 flex flex-col">
      {/* Header */}
      <div className="flex items-baseline justify-between border-b border-[#eee6d8] pb-2">
        <h2 className="serif text-[18px] font-bold text-[#1c1915]">
          {data.sector}
        </h2>
        <span
          className={`text-[13px] font-semibold ${signedClass(data.changePercent)}`}
        >
          {data.headerChangeFormatted}
        </span>
      </div>

      {/* WHAT'S NEW */}
      <div className="mt-3">
        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8c8273]">
          WHAT&apos;S NEW
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[#1c1915]">
          {data.whatsNew}
        </p>
      </div>

      {/* WHY SECTOR MOVES TODAY */}
      <div className="mt-3">
        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8c8273]">
          WHY {data.sector.toUpperCase()} MOVES TODAY
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[#1c1915]">
          {data.whyItMoves}
        </p>
      </div>

      {/* Headlines List */}
      <div className="mt-2 divide-y divide-[#eee6d8]">
        {data.articles.map((article) => (
          <ArticleRow key={article.id} article={article} />
        ))}
      </div>
    </section>
  );
}

export default function NewsPage() {
  const [data, setData] = useState<NewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNews = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const url = force ? "/api/news?force=true" : "/api/news";
      const payload = await fetchJson<NewsPayload>(url);
      setData(payload);
    } catch (err) {
      console.error("Failed to load news:", err);
      setError(err instanceof Error ? err.message : "Failed to load news feeds");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadNews();
  }, [loadNews]);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      {/* Top Header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="serif text-3xl font-bold text-[#1c1915]">News</h1>
          <p className="mt-1 text-sm muted max-w-3xl">
            Sector news feeds summarized in real-time. What&apos;s new and why
            the sector is moving today, plus articles you care about from your
            portfolio or watchlist.
          </p>
        </div>
        <div>
          <button
            onClick={() => loadNews(true)}
            disabled={refreshing}
            className="btn-ghost flex items-center gap-1.5 text-xs px-3 py-1.5 font-medium cursor-pointer disabled:opacity-50"
            title="Refresh news feeds now"
          >
            <svg
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="mb-6 panel p-4 border-[var(--down)] text-[var(--down)] text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={() => loadNews(true)}
            className="btn-ghost text-xs ml-4"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && !data ? (
        <div className="space-y-6 animate-pulse">
          <div className="panel p-5 h-64 bg-[#f8f5ee] rounded-xs" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="panel p-5 h-96 bg-[#f8f5ee] rounded-xs" />
              ))}
            </div>
            <div className="space-y-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="panel p-5 h-96 bg-[#f8f5ee] rounded-xs" />
              ))}
            </div>
          </div>
        </div>
      ) : data ? (
        <>
          {/* On your lists section */}
          {data.onYourLists.length > 0 && (
            <section className="panel p-5 mb-6">
              <h2 className="serif text-xl font-bold text-[#1c1915] mb-3">
                On your lists
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1 divide-y md:divide-y-0 divide-[#eee6d8]">
                {data.onYourLists.map((article) => (
                  <ArticleRow key={article.id} article={article} />
                ))}
              </div>
            </section>
          )}

          {/* 2-Column Sector Feeds */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Left Column: Technology, Energy, Consumer Defensive, Industrials, Basic Materials, Consumer Cyclical */}
            <div className="flex flex-col gap-6">
              {LEFT_SECTORS.map((sector) => (
                <SectorCard key={sector} data={data.sectors[sector]} />
              ))}
            </div>

            {/* Right Column: Communication Services, Financial Services, Real Estate, Healthcare, Utilities */}
            <div className="flex flex-col gap-6">
              {RIGHT_SECTORS.map((sector) => (
                <SectorCard key={sector} data={data.sectors[sector]} />
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
