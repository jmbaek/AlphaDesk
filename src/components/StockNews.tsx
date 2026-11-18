import { formatRelativeTime } from "@/lib/format";
import type { StockNewsItem } from "@/lib/types";

export function StockNews({
  symbol,
  name,
  items,
}: {
  symbol: string;
  name: string;
  items: StockNewsItem[];
}) {
  const label = name.trim() || symbol;

  return (
    <section className="panel p-4">
      <h2 className="serif text-xl">{`What's happening with ${symbol}`}</h2>
      <p className="mt-1 mb-3 text-xs muted">Latest Yahoo Finance headlines for {label}.</p>
      {!items.length ? (
        <p className="text-sm muted">No recent headlines yet.</p>
      ) : (
        <ul className="news-list">
          {items.map((item) => {
            const inner = (
              <>
                {item.thumbnail && (
                  <img
                    src={item.thumbnail}
                    alt=""
                    className="news-thumb"
                    width={56}
                    height={56}
                  />
                )}
                <span className="min-w-0">
                  <span className="news-title">{item.title}</span>
                  <span className="news-meta muted">
                    {item.publisher}
                    {item.publishedAt ? ` · ${formatRelativeTime(item.publishedAt)}` : ""}
                  </span>
                </span>
              </>
            );
            return (
              <li key={item.id} className="news-item">
                {item.link ? (
                  <a href={item.link} target="_blank" rel="noopener noreferrer" className="news-link">
                    {inner}
                  </a>
                ) : (
                  <div className="news-link">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}