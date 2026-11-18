# Alpha Desk

Local, personal investment analyzer inspired by Seeking Alpha Premium. It runs on your machine, keeps watchlists and notes in a local JSON file, and pulls market data from Yahoo Finance (no API key).

## Features

- **Quant ratings** (Strong Buy → Strong Sell) from five factor grades: Value, Growth, Profitability, Momentum, EPS Revisions
- **Wall Street consensus** and price-target upside
- **Dividend grades** (yield, safety, growth, consistency)
- **Stock pages** with chart, key stats, peers, estimates, financials, virtual analyst memo, and personal notes
- **Screener** and **Top Rated** lists over a ~1,000-name liquid universe (Russell 1000-style)
- **Watchlist**, **portfolio health score**, **compare**, **earnings calendar**, **price alerts**

This is a research helper, not investment advice.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3001](http://localhost:3001).

The first visit to **Screener** or **Top Rated** scores the universe in the background (several minutes). Rankings appear as names finish and are cached under `data/cache/` for 90 minutes.

Personal data lives in `data/store.json` (gitignored).
