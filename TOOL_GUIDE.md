# Alpha Desk tool guide

Personal, local investment research desk inspired by Seeking Alpha Premium. It runs on your machine, pulls public market data from Yahoo Finance (no API key), and keeps watchlists, notes, and holdings in a local JSON file.

This is a research helper, not investment advice. Ratings are relative to a ~1,000-name liquid universe, not the whole market.

---

## Architecture

```
Browser (localhost:3001)
        │
        ▼
Next.js App Router
  pages  →  UI
  /api/* →  route handlers
        │
        ├─ yahoo-finance2  →  Yahoo Finance (quotes, fundamentals, charts, movers)
        ├─ Quant engine    →  factor grades + composite rating vs sector peers
        ├─ data/cache/     →  disk cache (quotes, summaries, universe ranks)
        └─ data/store.json →  your watchlists, portfolio, notes, screens, alerts
```

| Layer | Role | Key files |
| --- | --- | --- |
| Pages | Screens you click through | `src/app/**/page.tsx` |
| API | Fetch, score, and persist | `src/app/api/**/route.ts` |
| Yahoo client | Timeouts, retries, cache keys | `src/lib/yahoo.ts` |
| Snapshots | Turn Yahoo payloads into a flat stock record | `src/lib/snapshots.ts` |
| Quant | Percentile ranks, letter grades, composite score | `src/lib/quant.ts` |
| Universe | ~1,000 liquid US names (Russell 1000-style) used for relative ranking | `src/lib/universe.ts` + `src/lib/universe.json` |
| Store | Personal data | `src/lib/store.ts` → `data/store.json` |

**Request path for a ticker page:** search or type `AAPL` → `/stock/AAPL` → `/api/stock/AAPL` → `quoteSummary` + chart + financials → snapshot → rank vs sector peers → Quant + Wall Street + dividend grades → UI.

**Request path for lists (Screener / Top Rated):** pages read the latest daily snapshot in `data/universe/` (written at 7:00 AM). They do not rescore the whole universe when you open the page.

Cache lifetimes (approximate):

| Data | TTL |
| --- | --- |
| Live quotes | 5 minutes (stale quotes are reused if Yahoo is slow) |
| Quote summary / financials | 45 minutes |
| Price charts | 30 minutes |
| Gainers / losers / trending | 10 minutes |
| Ranked universe | 90 minutes |

---

## How Quant ratings are built

Every covered stock gets a **Quant score** from 1.00 to 5.00 and a label:

| Score | Rating |
| --- | --- |
| ≥ 4.40 | Strong Buy |
| ≥ 3.60 | Buy |
| ≥ 2.60 | Hold |
| ≥ 1.80 | Sell |
| < 1.80 | Strong Sell |

The score is a weighted average of five factors. Each factor is the average percentile of its metrics versus **sector peers** (or the full universe if fewer than six sector names are available). Percentile → letter grade:

| Percentile vs peers | Grade |
| --- | --- |
| ≥ 93% | A+ |
| ≥ 85% | A |
| ≥ 77% | A- |
| ≥ 69% | B+ |
| … down through C / D … | |
| < 8% | F |

Weights:

| Factor | Weight | What it measures | Higher is better? |
| --- | --- | --- | --- |
| **Value** | 25% | Trailing P/E, forward P/E, P/B, P/S, PEG, EV/EBITDA | No (cheaper ranks higher) |
| **Growth** | 20% | Revenue growth, earnings growth, quarterly EPS growth | Yes |
| **Profitability** | 20% | ROE, ROA, profit / operating / gross margin, FCF yield | Yes |
| **Momentum** | 20% | 52-week change, vs S&P 500, vs 50-day and 200-day MAs, 52-week range position | Yes |
| **EPS Revisions** | 15% | 30d/90d EPS estimate changes, up vs down revisions, Wall Street score, target upside | Yes |

**Wall Street** is separate. Yahoo’s `recommendationMean` (1 = strong buy, 5 = strong sell) is mapped to the same five labels. Price-target **upside** is `targetMeanPrice / price − 1`.

**Dividend grades** (only if yield > 0):

- **Yield** — percentile vs sector yields
- **Safety** — payout ratio, with a boost for positive free cash flow and a penalty for high debt/equity
- **Growth** — proxy from revenue/earnings growth
- **Consistency** — coarse stand-in from payout staying in a reasonable band

### How to read a Quant strip

Look at the **label and the weakest factor**, not only the headline.

- **Buy + weak Value (D/F)** — quality or momentum is carrying a rich multiple. Fine if you believe growth; not a “cheap stock.”
- **Hold + strong Profitability** — the business is fine; price or estimates are not helping.
- **Strong Buy across the board** — rare in this universe of mega-caps. Double-check that peers loaded (peer count on the Quant tab).
- **Quant vs Wall Street disagree** — treat it as a flag, not a vote. Example: Quant Hold, Street Buy often means “analysts like it, the model thinks it is expensive vs peers.”

Letter grades are **relative**. An A in Value in Utilities is not comparable to an A in Value in Technology.

---

## Pages

### Market — `/`

**What it is.** Daily desk: indices, watchlist snapshot, Yahoo movers, trending tickers, and any Top Quant names already in cache.

**Data collection.** Server-rendered. In parallel it pulls:

- Index quotes: S&P 500, Dow, Nasdaq, Russell 2000, oil, gold, Bitcoin, 10-year yield
- Yahoo screeners: day gainers, day losers, most actives
- US trending symbols
- Watchlist quotes from `data/store.json`
- Cached universe ranks if Screener/Top Rated has already run

**How to read it.** Use this as a scanner, not a thesis.

- Indices tell you the tape (risk-on vs risk-off).
- Gainers/losers are **one-day** moves; they are not Quant ratings.
- Watchlist column is “did anything I care about gap?”
- Top Quant on this page is empty until the universe has been scored once.

**Example.** Nasdaq +1% with your watchlist mixed and NVDA on gainers → tape is fine, still open NVDA’s stock page before assuming the Quant rating changed (ratings update when summaries refresh, not tick-by-tick).

---

### Stock — `/stock/[symbol]`

**What it is.** Full research sheet: price, Quant + Wall Street, five factor grades, chart, peers, estimates, financials, dividends, generated memo, notes, price alert.

**Data collection.**

1. Yahoo `quoteSummary` (profile, valuation, financials, earnings trend/history, recommendation trend, upgrades/downgrades, calendar).
2. Daily chart (up to 5 years).
3. Annual statements via `fundamentalsTimeSeries`.
4. If fewer than six sector peers are cached, the app fetches up to ten names from the same sector in `src/lib/universe.ts` and ranks against them.
5. Notes and watchlist membership come from `data/store.json`.

Tabs:

| Tab | Contents |
| --- | --- |
| Overview | Chart, business summary, sector peers, key stats, price alert |
| FinViz | FinViz-style snapshot: dense 6-column stats, SMA/RSI/ATR/performance from the chart, analyst actions, description, officers, insiders |
| Quant | Each factor’s metrics vs sector median |
| Estimates | EPS surprises, forward EPS/revenue, recent rating actions |
| Financials | Annual revenue, operating income, net income, FCF, assets |
| Dividends | Yield / safety / growth / consistency grades |
| Analysis | Auto-written memo from the same numbers (not an LLM) |
| Notes | Your thesis, stored locally |

**How to read it.**

1. Price and one-day change = tape.
2. Quant vs Wall Street = model vs sell-side.
3. Open **Quant** and compare company vs **sector median**. A “bad” P/E is only bad if peers are cheaper.
4. **Estimates**: consecutive beats plus upward revisions support the EPS Revisions grade; misses plus downward revisions argue against chasing momentum.
5. **Analysis** restates the grades in prose. Use it as a checklist, then write your own note.

**Example A — AAPL (typical rich mega-cap).**  
Quant **Hold ~2.8**, Value **D+**, Profitability **B-**, Momentum **B+**, Wall Street **Buy**, tiny dividend with Safety **A+** / Yield **F**.  
Read: the Street likes it and the chart is not broken, but you are paying up vs tech peers. A long-term hold thesis has to come from franchise/quality, not from “it screens cheap.”

**Example B — NVDA (typical growth leader).**  
Quant **Buy ~3.7**, Value still mediocre (**C+**), other factors stronger.  
Read: the model is constructive because growth/momentum/revisions beat peers, not because the multiple is low. If Value is the only weak grade, a pullback that does not wreck estimates is the more interesting event than a new high.

---

### Screener — `/screener`

**What it is.** Filter the ranked universe by sector, Quant rating, Value grade, dividend yield, and max P/E. You can save a named screen.

**Data collection.** A LaunchAgent scores the full universe once a day at **7:00 AM** and writes `data/universe/universe-YYYY-MM-DDTHH-mm-ss.json`. Opening Screener, Top Rated, or Market Quant lists reads the latest snapshot. Filters run in memory on that file.

**How to read it.** Start wide, then tighten:

1. Rating = `Buy` or `Strong Buy` (model likes the whole package).
2. Optionally require Value ≥ `B-` if you only want cheaper names.
3. Add min yield if you want income.
4. Click through; do not buy from the table.

Saved screens are names only in the current UI (chips). They persist in `store.json`.

**Example.** Sector = Technology, rating = Buy, Value ≥ C: you get growth/momentum winners that are not the most expensive names. NVDA may appear; AAPL often will not if it is Hold.

---

### Top Rated — `/top`

**What it is.** Pre-cut lists from the same universe (top 25).

| List | Rule |
| --- | --- |
| Top Quant | Highest composite score |
| Top Value | Highest Value factor score |
| Top Growth | Highest Growth factor score |
| Top Tech | Technology sector, Quant order |
| Dividend quality | Yield > 1.5%, then Quant order |
| Smaller caps | Market cap under $40B, then Quant order |

**Data collection.** Same daily snapshot as the screener.

**How to read it.** These are idea lists. Top Value will look “boring” (financials, energy, staples). Top Growth / Top Tech will look expensive. Dividend quality can still be a poor total-return name if payout is high and growth is gone — open the stock page and read Safety.

**Example.** If Top Quant is all semiconductor/software momentum and Top Value is energy + banks, the tape is not “cheap.” Use Value list when you want mean-reversion candidates, Quant list when you want the model’s best overall scores.

---

### Watchlist — `/watchlist`

**What it is.** Ticker list with live-ish price, Quant, Wall Street, P/E, yield. Default **Core** list: AAPL, MSFT, NVDA, GOOGL, AMZN, META, BRK-B, JPM, UNH, LLY.

**Data collection.** Symbols from `store.json`. Quotes from Yahoo (cached ~5 minutes). Ratings from the ranked universe cache — so a name you just added may show price but **no Quant until** it has been analyzed (open its stock page, or run Screener).

**How to read it.** Daily “what moved” plus whether the model still agrees with you. A watchlist full of Holds with one Strong Sell is a prompt to reread that name, not an automatic sell.

**Example.** Add `COST`. Price appears immediately. Quant appears after the universe includes it or you open `/stock/COST`.

---

### Portfolio — `/portfolio`

**What it is.** Manual lots: ticker, shares, cost per share. Shows market value, P&amp;L, weight, sector mix, and a **health score**.

**Data collection.** Holdings from `store.json`. Prices from Yahoo. Quant from universe cache. Health = value-weighted average of Quant scores for names that have a rating, then mapped with the same Strong Buy…Strong Sell bands.

**How to read it.**

- Health **Buy** with a huge weight in one name is concentration, not diversification.
- P&amp;L is vs **your cost**, not vs Quant. You can be up on a Hold.
- Sector mix uses Quant sector labels when available.

**Example.** 50% NVDA (Buy 3.7) + 50% AAPL (Hold 2.8) → health near **Hold/Buy** (~3.25), tech-heavy. The score will not warn you about single-stock risk.

There is no broker link. You type fills yourself.

---

### Compare — `/compare`

**What it is.** Side-by-side Quant, grades, and key stats for up to six tickers (default: AAPL, MSFT, GOOGL, AMZN, META, NVDA).

**Data collection.** Each symbol runs the same `analyzeSymbol` path as the stock page (peers included).

**How to read it.** Compare **grades in one row**, not isolated P/Es. Forward P/E of 35 is only “high” if peers are 22.

**Example.** AAPL vs MSFT vs NVDA:
Add the list table with columns of Sector,  Market weight, and YTD return as in https://finance.yahoo.com/sectors/ .
In the heatmap, Calculate the Day Return by comparing current realtime value against the closing one on previous day.
| | AAPL | MSFT | NVDA |
| --- | --- | --- | --- |
| Quant (illustrative) | Hold 2.8 | Hold 3.0 | Buy 3.7 |
| Value | D+ | C | C+ |

Read: NVDA wins the model on this trio; none of them are Value A names. If you want cheap, this basket is the wrong starting point.

---

### Earnings — `/earnings`

**What it is.** Upcoming report dates for watchlist, portfolio, and a slice of the universe.

**Data collection.** `calendarEvents.earnings.earningsDate` from Yahoo summaries (cached when possible). Dates already in the universe cache are reused; others are fetched.

**How to read it.** A date is a calendar reminder, not a Quant change. Open the stock page **Estimates** tab before the print (prior surprises, current consensus). After the print, wait for the next summary refresh before trusting a new EPS Revisions grade.

**Example.** UNH on the list and in the portfolio → size the position and reread Safety/Value before the number, because a miss hits both the holding and the health score.

---

## Search

Header search calls Yahoo `search` and jumps to `/stock/{symbol}`. Use the official ticker (`BRK-B` not `BRK.B`). Any Yahoo-listed equity works on the stock page; **Screener / Top Rated** only rank the ~1,000-name universe unless that name was pulled in as a sector peer.

---

## Personal data

All of this stays on disk (`data/store.json`, gitignored):

- Watchlists
- Portfolio lots
- Notes on a symbol
- Saved screen names/filters
- Price alerts (saved on the stock page; they are stored, not pushed as notifications)

`data/cache/` is Yahoo responses plus the ranked universe. Delete it to force a full refresh.

---

## Suggested workflow

1. **Market** — tape + watchlist.
2. **Screener** or **Top Rated** — first visit builds the universe (wait).
3. Open 2–3 names → **Quant tab** + **Estimates**.
4. **Compare** if they are substitutes (e.g. MSFT vs GOOGL vs AMZN).
5. **Notes** for the thesis. **Portfolio** only for shares you actually hold.

**Worked idea.** “I want profitable tech that is not the most expensive.” Screener: Technology, Quant Buy, Value grade at least C. You might keep NVDA off the list if Value is only C+ and you required B. Then compare the remaining names on ROE, forward P/E vs median, and 30-day EPS revisions. If revisions are negative, ignore a strong Momentum grade — the estimate path is rolling over even if the chart looks fine.

---

## Limits (read this before trusting a grade)

- Universe is ~1,000 liquid US names, not the whole market. An “A” is “A vs this peer set.”
- Yahoo data can be delayed, incomplete, or oddly scaled (the app normalizes many percent fields; odd prints still happen).
- No Seeking Alpha articles, transcripts, or author ratings.
- No after-hours Quant. Cache can be up to 45–90 minutes stale.
- Dividend “years paid” is not computed.
- Alerts are stored locally; nothing emails or banners you yet.

If a grade looks wrong, open **Quant**, check **peer count**, and compare the raw metric to the sector median. Empty or identical C+ grades usually mean peers have not loaded yet — refresh the stock page once.
