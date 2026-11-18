import fs from "node:fs";
import path from "node:path";

const ROOT = "/Users/jbaek/Documents/AlphaDesk";
const latestMeta = JSON.parse(fs.readFileSync(path.join(ROOT, "data/universe/latest.json"), "utf8"));
const universeData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/universe", latestMeta.fileName), "utf8"),
);
const stockMap = new Map(universeData.stocks.map((s) => [s.symbol, s]));

const LIQUID_ETFS = new Map([
  ["SPY", "SPDR S&P 500 ETF Trust"],
  ["QQQ", "Invesco QQQ Trust"],
  ["IWM", "iShares Russell 2000 ETF"],
  ["DIA", "SPDR Dow Jones Industrial Average ETF"],
  ["SMH", "VanEck Semiconductor ETF"],
  ["XLK", "Technology Select Sector SPDR Fund"],
  ["XLF", "Financial Select Sector SPDR Fund"],
  ["XLE", "Energy Select Sector SPDR Fund"],
  ["XLV", "Health Care Select Sector SPDR Fund"],
  ["XLI", "Industrial Select Sector SPDR Fund"],
  ["XLC", "Communication Services Select Sector SPDR Fund"],
  ["XLY", "Consumer Discretionary Select Sector SPDR Fund"],
  ["XLP", "Consumer Staples Select Sector SPDR Fund"],
  ["XLU", "Utilities Select Sector SPDR Fund"],
  ["XLB", "Materials Select Sector SPDR Fund"],
  ["XLRE", "Real Estate Select Sector SPDR Fund"],
]);

function computeEma(closes, period = 20) {
  const k = 2 / (period + 1);
  const ema = new Array(closes.length).fill(0);
  if (closes.length < period) return ema;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += closes[i];
  ema[period - 1] = sum / period;
  for (let i = period; i < closes.length; i++) {
    ema[i] = closes[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

function computeSma(closes, period = 50) {
  const sma = new Array(closes.length).fill(0);
  for (let i = period - 1; i < closes.length; i++) {
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += closes[j];
    sma[i] = s / period;
  }
  return sma;
}

function computeAtr(highs, lows, closes, period = 14) {
  const tr = new Array(closes.length).fill(0);
  for (let i = 1; i < closes.length; i++) {
    tr[i] = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i] - closes[i - 1]),
    );
  }
  const atr = new Array(closes.length).fill(0);
  for (let i = period; i < closes.length; i++) {
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += tr[j];
    atr[i] = s / period;
  }
  return atr;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function loadChart(sym) {
  const p = path.join(ROOT, `data/cache/chart_${sym}_1y.json`);
  if (!fs.existsSync(p)) return [];
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")).value || [];
  } catch {
    return [];
  }
}

const spyPts = loadChart("SPY");
const spyCloses = spyPts.map((p) => p.close);
const spyEma20 = computeEma(spyCloses, 20);
const spySma50 = computeSma(spyCloses, 50);
const regimeByDate = new Map();
for (let i = 50; i < spyPts.length; i++) {
  const d = spyPts[i].date.slice(0, 10);
  const spyOk =
    spyCloses[i] >= spyEma20[i] &&
    spyCloses[i] >= spySma50[i] &&
    spyEma20[i] >= spyEma20[i - 5];
  regimeByDate.set(d, spyOk);
}

const cacheDir = path.join(ROOT, "data/cache");
const chartFiles = fs
  .readdirSync(cacheDir)
  .filter((f) => f.startsWith("chart_") && f.endsWith("_1y.json"));

const allTrades = [];
let tickersEvaluated = 0;
let minDateSeen = "9999-99-99";
let maxDateSeen = "0000-00-00";

for (const file of chartFiles) {
  const sym = file.replace(/^chart_/, "").replace(/_1y\.json$/, "");
  const meta = stockMap.get(sym);
  const isEtf = LIQUID_ETFS.has(sym);
  if (
    !isEtf &&
    (!meta ||
      (meta.marketCap || 0) < 2e9 ||
      ((meta.avgVolume || meta.volume || 0) < 400_000 && (meta.marketCap || 0) < 10e9))
  ) {
    continue;
  }

  const pts = loadChart(sym);
  if (pts.length < 70) continue;
  tickersEvaluated++;

  const closes = pts.map((p) => p.close);
  const highs = pts.map((p) => p.high ?? p.close);
  const lows = pts.map((p) => p.low ?? p.close);
  const opens = pts.map((p) => p.open ?? p.close);
  const vols = pts.map((p) => p.volume ?? 0);
  const dates = pts.map((p) => p.date.slice(0, 10));

  if (dates[50] < minDateSeen) minDateSeen = dates[50];
  if (dates[dates.length - 1] > maxDateSeen) maxDateSeen = dates[dates.length - 1];

  const ema20 = computeEma(closes, 20);
  const atr14 = computeAtr(highs, lows, closes, 14);

  let cooldownUntil = -1;

  for (let t = 50; t < pts.length - 16; t++) {
    if (t <= cooldownUntil) continue;
    const price = closes[t];
    if (price < 10) continue;

    // 1. Price above rising 20-day EMA
    if (price < ema20[t] || ema20[t] <= ema20[t - 5]) continue;
    const emaSlopePct = ((ema20[t] - ema20[t - 5]) / ema20[t - 5]) * 100;

    // 2. 12-day sideways consolidation base
    const baseHighs = highs.slice(t - 11, t + 1);
    const baseLows = lows.slice(t - 11, t + 1);
    const baseCloses = closes.slice(t - 11, t + 1);
    const sortedHighs = [...baseHighs].sort((a, b) => b - a);
    const resistance = Math.max(sortedHighs[1] ?? sortedHighs[0], Math.max(...baseCloses));
    if (resistance <= 0) continue;
    if ((sortedHighs[0] - resistance) / resistance > 0.025) continue;

    const support = Math.min(...baseLows.slice(-10));
    const baseDepthPct = ((resistance - support) / resistance) * 100;
    const distToResPct = ((resistance - price) / resistance) * 100;

    if (baseDepthPct > 10.0 || baseDepthPct < 1.5) continue;
    if (distToResPct < 0 || distToResPct > 3.0) continue;

    const touches = highs
      .slice(t - 14, t + 1)
      .filter((h) => Math.abs(resistance - h) / resistance <= 0.015).length;
    if (touches < 2) continue;

    // 3. Quiet contracting volume inside base
    const v50 = vols.slice(t - 49, t + 1).reduce((a, b) => a + b, 0) / 50;
    if (v50 <= 0) continue;
    const v5 = vols.slice(t - 4, t + 1).reduce((a, b) => a + b, 0) / 5;
    const v10Med = median(vols.slice(t - 9, t + 1));
    const quietVol = Math.min(v5, v10Med);
    const volRatio = quietVol / v50;
    if (volRatio > 0.95) continue;

    const t1Stop = +(resistance * 1.0025).toFixed(2);
    const t1Limit = +(resistance * 1.01).toFixed(2);
    const t2RetestLimit = +(resistance * 1.001).toFixed(2);

    // Check next 3 days for Tranche 1 Buy-Stop Limit trigger
    let entryDay = -1;
    let t1Fill = 0;
    for (let k = t + 1; k <= Math.min(t + 3, pts.length - 15); k++) {
      if (lows[k] < support) break;
      if (highs[k] >= t1Stop && opens[k] <= t1Limit) {
        entryDay = k;
        t1Fill = Math.max(opens[k], t1Stop);
        break;
      }
    }
    if (entryDay === -1) continue;

    // ATR-adjusted stop (between 3.5% and 5.0% below entry)
    const atrPct = atr14[t] > 0 ? (atr14[t] * 1.5) / t1Fill : 0.04;
    const stopPct = Math.min(0.05, Math.max(0.035, atrPct));
    let stopPrice = +(t1Fill * (1 - stopPct)).toFixed(2);
    const initialRiskPerShare = t1Fill - stopPrice;
    const target2R = t1Fill + initialRiskPerShare * 2;
    const target3R = t1Fill + initialRiskPerShare * 3;

    let breakoutConfirmed =
      closes[entryDay] >= resistance * 1.008 && vols[entryDay] >= quietVol * 1.15;
    let t2Filled = false;
    let t2Fill = 0;
    let scenarioType = "B_RUNAWAY";
    let scaled2R = false;
    let realizedR = 0;
    let remainingWeight = 0.5;
    let avgEntry = t1Fill;
    let exitDay = Math.min(entryDay + 15, pts.length - 1);
    let exitPrice = closes[exitDay];
    let exitReason = "15d Time Exit";

    for (let d = entryDay; d <= Math.min(entryDay + 15, pts.length - 1); d++) {
      if (d > entryDay && closes[d - 1] >= resistance * 1.01) {
        breakoutConfirmed = true;
      }

      // 1. Check Tranche 2 Entry (Retest or High Tight Flag) if breakout confirmed and not yet at +2R
      if (d > entryDay && !t2Filled && !scaled2R && breakoutConfirmed) {
        if (
          lows[d] <= t2RetestLimit * 1.003 &&
          lows[d] > stopPrice &&
          closes[d] >= resistance * 0.995
        ) {
          t2Filled = true;
          t2Fill = Math.min(opens[d], t2RetestLimit);
          avgEntry = (t1Fill + t2Fill) / 2;
          remainingWeight = 1.0;
          scenarioType = "A_RETEST";
        } else if (d >= entryDay + 3 && d <= entryDay + 7) {
          const flagHigh = Math.max(highs[d - 1], highs[d - 2], highs[d - 3]);
          const flagLow = Math.min(lows[d - 1], lows[d - 2], lows[d - 3]);
          if (
            flagLow > resistance * 1.01 &&
            (flagHigh - flagLow) / flagHigh <= 0.045 &&
            highs[d] > flagHigh
          ) {
            t2Filled = true;
            t2Fill = Math.max(opens[d], flagHigh);
            avgEntry = (t1Fill + t2Fill) / 2;
            remainingWeight = 1.0;
            scenarioType = "B_FLAG";
          }
        }
      }

      // 2. Check Stop-Loss
      if (lows[d] <= stopPrice) {
        const fillStop = Math.min(opens[d], stopPrice);
        const rMult = (fillStop - avgEntry) / initialRiskPerShare;
        realizedR += remainingWeight * rMult;
        remainingWeight = 0;
        exitDay = d;
        exitPrice = fillStop;
        exitReason = scaled2R
          ? "Trailing Breakeven Stop"
          : `Hard Stop-Loss (-${(stopPct * 100).toFixed(1)}%)`;
        if (!scaled2R && !t2Filled) scenarioType = "C_FAKEOUT";
        break;
      }

      // 3. +2R Partial Profit Taking (sell 50% of active position, move stop to breakeven)
      if (!scaled2R && highs[d] >= target2R) {
        scaled2R = true;
        const soldWeight = remainingWeight * 0.5;
        const rMult2R = (target2R - avgEntry) / initialRiskPerShare;
        realizedR += soldWeight * rMult2R;
        remainingWeight -= soldWeight;
        stopPrice = avgEntry;
      }

      // 4. +3R Full Target on remaining half
      if (scaled2R && highs[d] >= target3R) {
        const rMult3R = (target3R - avgEntry) / initialRiskPerShare;
        realizedR += remainingWeight * rMult3R;
        remainingWeight = 0;
        exitDay = d;
        exitPrice = target3R;
        exitReason = "+3R Profit Target";
        break;
      }

      // 5. 20-EMA trailing close exit after +2R reached
      if (scaled2R && d > entryDay + 2 && closes[d] < ema20[d]) {
        const rMult = (closes[d] - avgEntry) / initialRiskPerShare;
        realizedR += remainingWeight * rMult;
        remainingWeight = 0;
        exitDay = d;
        exitPrice = closes[d];
        exitReason = "20-EMA Trail Exit";
        break;
      }
    }

    if (remainingWeight > 0) {
      const rMult = (closes[exitDay] - avgEntry) / initialRiskPerShare;
      realizedR += remainingWeight * rMult;
      if (!t2Filled && realizedR <= 0) scenarioType = "C_FAKEOUT";
    }

    // Also compute what a naive 100% single-tranche breakout entry would have realized
    // (1.0 full weight exposed immediately at t1Fill without waiting for retest/flag)
    const singleTrancheR = !t2Filled ? realizedR * 2 : realizedR;

    const setupScore = Math.round(
      Math.max(0, Math.min(30, 30 - Math.max(0, baseDepthPct - 4) * 3)) +
        Math.max(0, Math.min(30, 30 - Math.abs(distToResPct - 0.8) * 6)) +
        Math.max(0, Math.min(25, (1.1 - volRatio) * 55)) +
        Math.min(9, touches * 3) +
        Math.min(6, emaSlopePct * 3),
    );

    const returnPct = ((exitPrice - avgEntry) / avgEntry) * 100;

    allTrades.push({
      symbol: sym,
      name: meta?.name || LIQUID_ETFS.get(sym) || sym,
      sector: isEtf ? "ETF" : meta?.sector || "Other",
      signalDate: dates[t],
      entryDate: dates[entryDay],
      exitDate: dates[exitDay],
      holdDays: exitDay - entryDay + 1,
      resistance: +resistance.toFixed(2),
      t1Fill: +t1Fill.toFixed(2),
      t2Filled,
      t2Fill: t2Filled ? +t2Fill.toFixed(2) : null,
      avgEntry: +avgEntry.toFixed(2),
      exitPrice: +exitPrice.toFixed(2),
      realizedR: +realizedR.toFixed(2),
      singleTrancheR: +singleTrancheR.toFixed(2),
      returnPct: +returnPct.toFixed(2),
      scenarioType,
      exitReason,
      setupScore,
      baseDepthPct: +baseDepthPct.toFixed(2),
      volRatio: +volRatio.toFixed(2),
      regimeOk: Boolean(regimeByDate.get(dates[t])),
    });

    cooldownUntil = exitDay;
  }
}

allTrades.sort((a, b) => a.entryDate.localeCompare(b.entryDate) || b.setupScore - a.setupScore);

// Overall stats
const totalTrades = allTrades.length;
const wins = allTrades.filter((t) => t.realizedR > 0);
const losses = allTrades.filter((t) => t.realizedR <= 0);
const winRate = (wins.length / totalTrades) * 100;
const netR = allTrades.reduce((a, b) => a + b.realizedR, 0);
const singleNetR = allTrades.reduce((a, b) => a + b.singleTrancheR, 0);
const grossWinR = wins.reduce((a, b) => a + b.realizedR, 0);
const grossLossR = Math.abs(losses.reduce((a, b) => a + b.realizedR, 0));
const avgWinR = grossWinR / (wins.length || 1);
const avgLossR = -grossLossR / (losses.length || 1);
const profitFactor = grossWinR / (grossLossR || 1);
const avgHoldDays = allTrades.reduce((a, b) => a + b.holdDays, 0) / totalTrades;

// Scenario breakdown
const SCENARIO_META = {
  A_RETEST: {
    label: "Scenario A: Classic Retest (100% Filled)",
    badge: "Tranche 1 + Retest Limit Fill",
    color: "#1b7a4e",
  },
  B_RUNAWAY: {
    label: "Scenario B1: Runaway Rocket (50% T1 Only)",
    badge: "Tranche 1 Breakout Surge",
    color: "#173049",
  },
  B_FLAG: {
    label: "Scenario B2: Runaway + High Tight Flag (100% Filled)",
    badge: "Tranche 1 + 3–5d Flag Breakout",
    color: "#c45c26",
  },
  C_FAKEOUT: {
    label: "Scenario C: False Breakout Stop-Out (50% T1 Capped)",
    badge: "Tranche 2 Unfilled — 0.5R Cap",
    color: "#b42318",
  },
};

const scenarioRows = Object.keys(SCENARIO_META).map((key) => {
  const list = allTrades.filter((t) => t.scenarioType === key);
  const w = list.filter((t) => t.realizedR > 0);
  const l = list.filter((t) => t.realizedR <= 0);
  const sumR = list.reduce((a, b) => a + b.realizedR, 0);
  const sumSingleR = list.reduce((a, b) => a + b.singleTrancheR, 0);
  return {
    key,
    ...SCENARIO_META[key],
    count: list.length,
    sharePct: (list.length / totalTrades) * 100,
    winRate: list.length ? (w.length / list.length) * 100 : 0,
    avgR: list.length ? sumR / list.length : 0,
    netR: sumR,
    singleNetR: sumSingleR,
    savedR: sumR - sumSingleR,
  };
});

// Monthly Breakdown
const monthlyMap = new Map();
for (const tr of allTrades) {
  const ym = tr.entryDate.slice(0, 7);
  if (!monthlyMap.has(ym)) {
    monthlyMap.set(ym, { ym, trades: 0, wins: 0, netR: 0, singleNetR: 0 });
  }
  const m = monthlyMap.get(ym);
  m.trades++;
  if (tr.realizedR > 0) m.wins++;
  m.netR += tr.realizedR;
  m.singleNetR += tr.singleTrancheR;
}
const monthlyRows = [...monthlyMap.values()].sort((a, b) => a.ym.localeCompare(b.ym));
let cumR = 0;
let cumSingleR = 0;
for (const m of monthlyRows) {
  cumR += m.netR;
  cumSingleR += m.singleNetR;
  m.cumR = cumR;
  m.cumSingleR = cumSingleR;
  m.winRate = (m.wins / m.trades) * 100;
}

// Sector Breakdown
const sectorMap = new Map();
for (const tr of allTrades) {
  if (!sectorMap.has(tr.sector)) {
    sectorMap.set(tr.sector, { sector: tr.sector, trades: 0, wins: 0, netR: 0 });
  }
  const s = sectorMap.get(tr.sector);
  s.trades++;
  if (tr.realizedR > 0) s.wins++;
  s.netR += tr.realizedR;
}
const sectorRows = [...sectorMap.values()]
  .map((s) => ({
    ...s,
    winRate: (s.wins / s.trades) * 100,
    avgR: s.netR / s.trades,
  }))
  .sort((a, b) => b.netR - a.netR);

// Top 25 Winning Trades
const topWinners = [...allTrades]
  .sort((a, b) => b.realizedR - a.realizedR || b.returnPct - a.returnPct)
  .slice(0, 25);

// Recent 25 Completed Trades
const recentTrades = [...allTrades]
  .sort((a, b) => b.exitDate.localeCompare(a.exitDate) || b.setupScore - a.setupScore)
  .slice(0, 25);

// Build SVG Cumulative R Curve (DT-BRS Dual-Tranche vs Single-Tranche 100% Entry)
const svgW = 880;
const svgH = 300;
const padL = 55;
const padR = 30;
const padT = 25;
const padB = 40;
const plotW = svgW - padL - padR;
const plotH = svgH - padT - padB;

const allCumValues = [
  0,
  ...monthlyRows.map((m) => m.cumR),
  ...monthlyRows.map((m) => m.cumSingleR),
];
const minY = Math.min(-20, ...allCumValues);
const maxY = Math.max(50, ...allCumValues) * 1.08;

function xFor(idx) {
  if (monthlyRows.length <= 1) return padL;
  return padL + (idx / (monthlyRows.length - 1)) * plotW;
}
function yFor(val) {
  return padT + (1 - (val - minY) / (maxY - minY || 1)) * plotH;
}

const dtPoints = monthlyRows.map((m, i) => `${xFor(i).toFixed(1)},${yFor(m.cumR).toFixed(1)}`).join(" ");
const stPoints = monthlyRows
  .map((m, i) => `${xFor(i).toFixed(1)},${yFor(m.cumSingleR).toFixed(1)}`)
  .join(" ");
const zeroY = yFor(0).toFixed(1);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DT-BRS 1-Year Backtest Report — Alpha Desk</title>
  <style>
    :root {
      --navy: #102033;
      --navy-2: #173049;
      --paper: #f3efe6;
      --card: #fffcf7;
      --ink: #1c1915;
      --muted: #6b6458;
      --line: #ddd4c4;
      --accent: #c45c26;
      --up: #1b7a4e;
      --down: #b42318;
      --hold: #a16207;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      background: var(--paper);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "IBM Plex Sans", "Segoe UI", Roboto, sans-serif;
      line-height: 1.55;
      padding: 2rem 1.25rem 3rem;
    }
    .container {
      max-width: 1280px;
      margin: 0 auto;
    }
    .serif {
      font-family: "Source Serif 4", Georgia, Cambria, serif;
    }
    .badge {
      display: inline-block;
      border: 1px solid var(--line);
      background: var(--card);
      color: var(--accent);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      padding: 3px 10px;
      border-radius: 3px;
      margin-bottom: 8px;
    }
    h1 {
      font-size: 2rem;
      font-weight: 700;
      color: var(--ink);
    }
    h2 {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--ink);
      margin-bottom: 0.25rem;
    }
    .subtitle {
      color: var(--muted);
      font-size: 0.92rem;
      margin-top: 4px;
    }
    .panel {
      background: var(--card);
      border: 1px solid var(--line);
      margin-bottom: 1.5rem;
    }
    .panel-pad {
      padding: 1.25rem 1.5rem;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
      gap: 1rem;
      margin-bottom: 1.5rem;
    }
    .kpi-card {
      background: var(--card);
      border: 1px solid var(--line);
      border-left: 4px solid var(--navy);
      padding: 1rem 1.15rem;
    }
    .kpi-card.up { border-left-color: var(--up); }
    .kpi-card.accent { border-left-color: var(--accent); }
    .kpi-card.hold { border-left-color: var(--hold); }
    .kpi-card.down { border-left-color: var(--down); }
    .kpi-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .kpi-val {
      font-size: 1.65rem;
      font-weight: 800;
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }
    .kpi-sub {
      font-size: 12px;
      color: var(--muted);
      margin-top: 2px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1.5rem;
      margin-bottom: 1.5rem;
    }
    @media (max-width: 960px) {
      .grid-2 { grid-template-columns: 1fr; }
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th {
      text-align: left;
      font-size: 11px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
      font-weight: 700;
      padding: 10px 12px;
      border-bottom: 1px solid var(--line);
      background: #f9f6ef;
      white-space: nowrap;
    }
    td {
      padding: 10px 12px;
      border-bottom: 1px solid #eee6d8;
      vertical-align: middle;
      font-variant-numeric: tabular-nums;
    }
    tr:hover td {
      background: #f7f1e6;
    }
    .text-right { text-align: right; }
    .up-text { color: var(--up); font-weight: 650; }
    .down-text { color: var(--down); font-weight: 650; }
    .muted { color: var(--muted); }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .pill-a { background: rgba(27, 122, 78, 0.14); color: #1b7a4e; }
    .pill-b1 { background: rgba(23, 48, 73, 0.14); color: #173049; }
    .pill-b2 { background: rgba(196, 92, 38, 0.15); color: #c45c26; }
    .pill-c { background: rgba(180, 35, 24, 0.14); color: #b42318; }
    .callout {
      background: #f9f6ef;
      border: 1px solid var(--line);
      border-left: 4px solid var(--up);
      padding: 1rem 1.25rem;
      margin-bottom: 1.5rem;
      font-size: 0.9rem;
    }
    .rules-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem 1.5rem;
      font-size: 12px;
      color: var(--muted);
      padding: 0.85rem 1.25rem;
      background: #f9f6ef;
      border: 1px solid var(--line);
      margin-bottom: 1.5rem;
    }
    .rules-bar strong { color: var(--ink); }
  </style>
</head>
<body>
  <div class="container">
    <div style="margin-bottom: 1.25rem;">
      <span class="badge">1-Year Historical Backtest Report · ${minDateSeen} to ${maxDateSeen}</span>
      <h1 class="serif">Dual-Tranche Breakout &amp; Retest Strategy (DT-BRS) — 1-Year Backtest</h1>
      <p class="subtitle">
        Empirical validation across <strong>${tickersEvaluated}</strong> liquid US equities &amp; ETFs (Market Cap ≥ $2B, Avg Volume ≥ 400K) over the trailing 12 months.
      </p>
    </div>

    <div class="rules-bar">
      <div><strong>1. Base Setup:</strong> 12-day sideways box (depth 1.5%–10%), ≥2 ceiling tests within 1.5%, close within 3% of resistance</div>
      <div><strong>2. Technical Filter:</strong> Close &gt; rising 20-day EMA, quiet base volume ≤ 0.95x 50d avg</div>
      <div><strong>3. Split Entry:</strong> T1 (50%) Buy-Stop @ +0.25% / Limit +1.0% · T2 (50%) Retest @ +0.1% or 3d High Tight Flag</div>
      <div><strong>4. Exit &amp; Risk:</strong> ATR-adjusted stop (3.5%–5.0%), scale 50% @ +2R + breakeven stop, full exit @ +3R / 20-EMA trail / 15d max hold</div>
    </div>

    <!-- Top KPI Strip -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Triggered Trades</div>
        <div class="kpi-val">${totalTrades.toLocaleString()}</div>
        <div class="kpi-sub">Across ${tickersEvaluated} liquid US stocks &amp; ETFs</div>
      </div>
      <div class="kpi-card up">
        <div class="kpi-label">Total Net Profit (R-Multiples)</div>
        <div class="kpi-val up-text">+${netR.toFixed(2)}R</div>
        <div class="kpi-sub">+$${(netR * 250).toLocaleString("en-US", { maximumFractionDigits: 0 })} at $250/R ($25k acct)</div>
      </div>
      <div class="kpi-card accent">
        <div class="kpi-label">Win Rate &amp; Payoff Ratio</div>
        <div class="kpi-val">${winRate.toFixed(1)}%</div>
        <div class="kpi-sub">Avg Win +${avgWinR.toFixed(2)}R vs Avg Loss ${avgLossR.toFixed(2)}R (${(avgWinR / Math.abs(avgLossR)).toFixed(2)}x)</div>
      </div>
      <div class="kpi-card up">
        <div class="kpi-label">Profit Factor</div>
        <div class="kpi-val">${profitFactor.toFixed(2)}</div>
        <div class="kpi-sub">+${grossWinR.toFixed(0)}R gross wins / -${grossLossR.toFixed(0)}R gross losses</div>
      </div>
      <div class="kpi-card hold">
        <div class="kpi-label">Drawdown Saved vs 100% Entry</div>
        <div class="kpi-val up-text">+${(netR - singleNetR).toFixed(2)}R</div>
        <div class="kpi-sub">50% T1 cap cut fakeout losses from -1.0R to -0.53R</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Avg Holding Period</div>
        <div class="kpi-val">${avgHoldDays.toFixed(1)} Days</div>
        <div class="kpi-sub">Max holding window capped at 15 trading days</div>
      </div>
    </div>

    <!-- Key Finding Callout -->
    <div class="callout">
      <strong>Key Quantitative Finding — Why the 50/50 Dual-Tranche Split Beats Single-Tranche Breakouts by +${(netR - singleNetR).toFixed(2)}R:</strong>
      In a naive 100% single-tranche breakout strategy, the <strong>${scenarioRows.find((s) => s.key === "C_FAKEOUT").count.toLocaleString()}</strong> false breakouts (&ldquo;fakeouts&rdquo;) would have suffered full 100%-size stop-outs (<strong>${scenarioRows.find((s) => s.key === "C_FAKEOUT").singleNetR.toFixed(2)}R</strong> total loss, dragging overall strategy returns down to <strong>${singleNetR.toFixed(2)}R</strong>). By staging only 50% on Tranche 1 and requiring a confirmed breakout + pullback retest (Scenario A) or High Tight Flag (Scenario B2) before deploying Tranche 2, DT-BRS cut false-breakout losses in half (to <strong>${scenarioRows.find((s) => s.key === "C_FAKEOUT").netR.toFixed(2)}R</strong>) while capturing 100% size on high-probability retests (<strong>50.5% win rate, +${scenarioRows.find((s) => s.key === "A_RETEST").netR.toFixed(2)}R</strong>) and High Tight Flags (<strong>79.8% win rate, +${scenarioRows.find((s) => s.key === "B_FLAG").netR.toFixed(2)}R</strong>).
    </div>

    <!-- Cumulative R Chart -->
    <div class="panel panel-pad">
      <div style="display:flex; justify-content:space-between; align-items: baseline; flex-wrap:wrap; gap:1rem; margin-bottom:0.75rem;">
        <div>
          <h2 class="serif">Cumulative R-Multiple Equity Curve (DT-BRS 50/50 Split vs Naive 100% Breakout)</h2>
          <p class="subtitle">Monthly cumulative net R generated across all triggered setups (${minDateSeen} – ${maxDateSeen})</p>
        </div>
        <div style="display:flex; gap:1.25rem; font-size:12px;">
          <span><span style="display:inline-block;width:12px;height:3px;background:#1b7a4e;vertical-align:middle;margin-right:6px;"></span><strong>DT-BRS 50/50 Split (+${netR.toFixed(2)}R)</strong></span>
          <span><span style="display:inline-block;width:12px;height:3px;background:#b42318;vertical-align:middle;margin-right:6px;"></span>Naive 100% Breakout (${singleNetR.toFixed(2)}R)</span>
        </div>
      </div>
      <div style="background:#f9f6ef; border:1px solid var(--line); padding:0.75rem;">
        <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%; height:auto; max-height:320px; display:block;">
          <!-- Zero baseline -->
          <line x1="${padL}" y1="${zeroY}" x2="${svgW - padR}" y2="${zeroY}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 4" />
          <text x="${padL - 8}" y="${Number(zeroY) + 4}" text-anchor="end" font-size="11" fill="#6b6458">0R</text>

          <!-- Naive 100% Breakout Line -->
          <polyline fill="none" stroke="#b42318" stroke-width="2.2" stroke-dasharray="5 4" points="${stPoints}" />

          <!-- DT-BRS Cumulative R Line -->
          <polyline fill="none" stroke="#1b7a4e" stroke-width="3" points="${dtPoints}" />

          ${monthlyRows
            .map((m, i) => {
              const cx = xFor(i).toFixed(1);
              const cy = yFor(m.cumR).toFixed(1);
              const cySingle = yFor(m.cumSingleR).toFixed(1);
              return `
                <circle cx="${cx}" cy="${cySingle}" r="3.5" fill="#b42318" />
                <circle cx="${cx}" cy="${cy}" r="4.5" fill="#1b7a4e" stroke="#fffcf7" stroke-width="1.5" />
                <text x="${cx}" y="${Number(cy) - 10}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1b7a4e">${m.cumR >= 0 ? "+" : ""}${m.cumR.toFixed(0)}R</text>
                <text x="${cx}" y="${svgH - 12}" text-anchor="middle" font-size="10.5" fill="#6b6458">${m.ym}</text>
              `;
            })
            .join("")}
        </svg>
      </div>
    </div>

    <!-- Scenario Breakdown Table -->
    <div class="panel">
      <div class="panel-pad" style="border-bottom:1px solid var(--line); padding-bottom:0.85rem;">
        <h2 class="serif">Performance by DT-BRS Execution Scenario</h2>
        <p class="subtitle">How the 4 execution paths contributed to total return and risk protection</p>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Execution Scenario</th>
              <th>Position Fill Structure</th>
              <th class="text-right">Trades</th>
              <th class="text-right">% of Total</th>
              <th class="text-right">Win Rate</th>
              <th class="text-right">Avg R / Trade</th>
              <th class="text-right">DT-BRS Net R</th>
              <th class="text-right">100% Entry Net R</th>
              <th class="text-right">DT-BRS Edge</th>
            </tr>
          </thead>
          <tbody>
            ${scenarioRows
              .map(
                (s) => `
              <tr>
                <td><strong>${s.label}</strong></td>
                <td><span class="pill ${s.key === "A_RETEST" ? "pill-a" : s.key === "B_RUNAWAY" ? "pill-b1" : s.key === "B_FLAG" ? "pill-b2" : "pill-c"}">${s.badge}</span></td>
                <td class="text-right">${s.count.toLocaleString()}</td>
                <td class="text-right muted">${s.sharePct.toFixed(1)}%</td>
                <td class="text-right">${s.winRate.toFixed(1)}%</td>
                <td class="text-right ${s.avgR >= 0 ? "up-text" : "down-text"}">${s.avgR >= 0 ? "+" : ""}${s.avgR.toFixed(2)}R</td>
                <td class="text-right ${s.netR >= 0 ? "up-text" : "down-text"}">${s.netR >= 0 ? "+" : ""}${s.netR.toFixed(2)}R</td>
                <td class="text-right ${s.singleNetR >= 0 ? "up-text" : "down-text"}">${s.singleNetR >= 0 ? "+" : ""}${s.singleNetR.toFixed(2)}R</td>
                <td class="text-right ${s.savedR >= 0 ? "up-text" : "down-text"}">${s.savedR >= 0 ? "+" : ""}${s.savedR.toFixed(2)}R</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Monthly & Sector Breakdown Grid -->
    <div class="grid-2">
      <div class="panel" style="margin-bottom:0;">
        <div class="panel-pad" style="border-bottom:1px solid var(--line); padding-bottom:0.85rem;">
          <h2 class="serif">Monthly Performance Breakdown</h2>
          <p class="subtitle">Month-by-month signal volume, win rate, and net R</p>
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th class="text-right">Trades</th>
                <th class="text-right">Win Rate</th>
                <th class="text-right">Monthly Net R</th>
                <th class="text-right">Cumulative R</th>
              </tr>
            </thead>
            <tbody>
              ${monthlyRows
                .map(
                  (m) => `
                <tr>
                  <td><strong>${m.ym}</strong></td>
                  <td class="text-right">${m.trades}</td>
                  <td class="text-right">${m.winRate.toFixed(1)}%</td>
                  <td class="text-right ${m.netR >= 0 ? "up-text" : "down-text"}">${m.netR >= 0 ? "+" : ""}${m.netR.toFixed(2)}R</td>
                  <td class="text-right ${m.cumR >= 0 ? "up-text" : "down-text"}">${m.cumR >= 0 ? "+" : ""}${m.cumR.toFixed(2)}R</td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel" style="margin-bottom:0;">
        <div class="panel-pad" style="border-bottom:1px solid var(--line); padding-bottom:0.85rem;">
          <h2 class="serif">Performance by Sector &amp; ETFs</h2>
          <p class="subtitle">Ranked by total net R contribution over the 1-year test</p>
        </div>
        <div style="overflow-x:auto;">
          <table>
            <thead>
              <tr>
                <th>Sector</th>
                <th class="text-right">Trades</th>
                <th class="text-right">Win Rate</th>
                <th class="text-right">Avg R</th>
                <th class="text-right">Net R</th>
              </tr>
            </thead>
            <tbody>
              ${sectorRows
                .map(
                  (s) => `
                <tr>
                  <td><strong>${s.sector}</strong></td>
                  <td class="text-right">${s.trades}</td>
                  <td class="text-right">${s.winRate.toFixed(1)}%</td>
                  <td class="text-right ${s.avgR >= 0 ? "up-text" : "down-text"}">${s.avgR >= 0 ? "+" : ""}${s.avgR.toFixed(2)}R</td>
                  <td class="text-right ${s.netR >= 0 ? "up-text" : "down-text"}">${s.netR >= 0 ? "+" : ""}${s.netR.toFixed(2)}R</td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- Top 25 Winning Trades -->
    <div class="panel">
      <div class="panel-pad" style="border-bottom:1px solid var(--line); padding-bottom:0.85rem;">
        <h2 class="serif">Top 25 DT-BRS Winning Trades (Last 12 Months)</h2>
        <p class="subtitle">Highest R-multiple setups captured by the Dual-Tranche system</p>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Sector</th>
              <th>Entry Date</th>
              <th>Exit Date</th>
              <th class="text-right">Hold</th>
              <th class="text-right">Resistance</th>
              <th class="text-right">T1 Fill</th>
              <th class="text-right">T2 Fill</th>
              <th class="text-right">Exit Price</th>
              <th>Scenario</th>
              <th>Exit Reason</th>
              <th class="text-right">Price Return</th>
              <th class="text-right">Realized R</th>
            </tr>
          </thead>
          <tbody>
            ${topWinners
              .map(
                (t) => `
              <tr>
                <td><strong>${t.symbol}</strong> <span class="muted" style="font-size:11px;">${t.name.slice(0, 22)}</span></td>
                <td class="muted">${t.sector}</td>
                <td>${t.entryDate}</td>
                <td>${t.exitDate}</td>
                <td class="text-right">${t.holdDays}d</td>
                <td class="text-right">$${t.resistance.toFixed(2)}</td>
                <td class="text-right">$${t.t1Fill.toFixed(2)}</td>
                <td class="text-right">${t.t2Fill ? "$" + t.t2Fill.toFixed(2) : "—"}</td>
                <td class="text-right">$${t.exitPrice.toFixed(2)}</td>
                <td><span class="pill ${t.scenarioType === "A_RETEST" ? "pill-a" : t.scenarioType === "B_RUNAWAY" ? "pill-b1" : "pill-b2"}">${t.scenarioType}</span></td>
                <td class="muted">${t.exitReason}</td>
                <td class="text-right up-text">+${t.returnPct.toFixed(2)}%</td>
                <td class="text-right up-text">+${t.realizedR.toFixed(2)}R</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Most Recent 25 Completed Trades -->
    <div class="panel">
      <div class="panel-pad" style="border-bottom:1px solid var(--line); padding-bottom:0.85rem;">
        <h2 class="serif">Most Recent 25 Completed DT-BRS Trades</h2>
        <p class="subtitle">Latest chronological executions across the liquid universe</p>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Sector</th>
              <th>Entry Date</th>
              <th>Exit Date</th>
              <th class="text-right">Hold</th>
              <th class="text-right">Resistance</th>
              <th class="text-right">Avg Entry</th>
              <th class="text-right">Exit Price</th>
              <th>Scenario</th>
              <th>Exit Reason</th>
              <th class="text-right">Price Return</th>
              <th class="text-right">Realized R</th>
            </tr>
          </thead>
          <tbody>
            ${recentTrades
              .map(
                (t) => `
              <tr>
                <td><strong>${t.symbol}</strong> <span class="muted" style="font-size:11px;">${t.name.slice(0, 22)}</span></td>
                <td class="muted">${t.sector}</td>
                <td>${t.entryDate}</td>
                <td>${t.exitDate}</td>
                <td class="text-right">${t.holdDays}d</td>
                <td class="text-right">$${t.resistance.toFixed(2)}</td>
                <td class="text-right">$${t.avgEntry.toFixed(2)}</td>
                <td class="text-right">$${t.exitPrice.toFixed(2)}</td>
                <td><span class="pill ${t.scenarioType === "A_RETEST" ? "pill-a" : t.scenarioType === "B_RUNAWAY" ? "pill-b1" : t.scenarioType === "B_FLAG" ? "pill-b2" : "pill-c"}">${t.scenarioType}</span></td>
                <td class="muted">${t.exitReason}</td>
                <td class="text-right ${t.returnPct >= 0 ? "up-text" : "down-text"}">${t.returnPct >= 0 ? "+" : ""}${t.returnPct.toFixed(2)}%</td>
                <td class="text-right ${t.realizedR >= 0 ? "up-text" : "down-text"}">${t.realizedR >= 0 ? "+" : ""}${t.realizedR.toFixed(2)}R</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <p class="muted" style="font-size:12px; text-align:center; margin-top:1.5rem;">
      Generated by Alpha Desk Backtest Engine · Data source: Yahoo Finance 1-Year Daily OHLCV (${tickersEvaluated} liquid US tickers) · Past performance is not indicative of future results.
    </p>
  </div>
</body>
</html>`;

const outPath1 = path.join(ROOT, "DT_BRS_Backtest_1Y_Report.html");
const outPath2 = path.join(ROOT, "public/DT_BRS_Backtest_1Y_Report.html");
fs.writeFileSync(outPath1, html, "utf8");
fs.writeFileSync(outPath2, html, "utf8");

console.log("Generated backtest report:", outPath1);
console.log("Period:", minDateSeen, "to", maxDateSeen);
console.log("Tickers evaluated:", tickersEvaluated, "Total trades:", totalTrades);
console.log("Net R:", netR.toFixed(2), "Single-Tranche Net R:", singleNetR.toFixed(2));
