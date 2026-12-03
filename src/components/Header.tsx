"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { SearchBox } from "./SearchBox";

const LINKS = [
  { href: "/", label: "Market" },
  { href: "/news", label: "News" },
  { href: "/screener", label: "Screener" },
  { href: "/top", label: "Top Rated" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/compare", label: "Compare" },
  { href: "/earnings", label: "Earnings" },
  { href: "/strategy", label: "Strategy" },
  { href: "/bond-etf", label: "Bond ETF" },
];

export function Header() {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <header className="sticky top-0 z-30 bg-[var(--navy)] text-[#f4efe6]">
      <div className="mx-auto flex max-w-[1320px] items-center gap-6 px-6 py-3">
        <Link href="/" className="shrink-0">
          <div className="serif text-[22px] leading-none tracking-tight">Alpha Desk</div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-[#c9b89a]">
            Personal research
          </div>
        </Link>
        <nav className="hidden items-center divide-x divide-[#5a7390] text-[18px] leading-none whitespace-nowrap md:flex">
          {LINKS.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`px-3 py-0.5 first:pl-0 ${
                  active ? "text-white" : "text-[#c9b89a] hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <select
          className="md:hidden max-w-[140px] border border-[#34506d] bg-[#0c1b2c] px-2 py-1 text-sm text-[#f4efe6]"
          value={LINKS.find((link) => (link.href === "/" ? pathname === "/" : pathname.startsWith(link.href)))?.href ?? "/"}
          onChange={(event) => {
            router.push(event.target.value);
          }}
        >
          {LINKS.map((link) => (
            <option key={link.href} value={link.href}>
              {link.label}
            </option>
          ))}
        </select>
        <div className="ml-auto w-full max-w-sm">
          <SearchBox />
        </div>
      </div>
    </header>
  );
}
