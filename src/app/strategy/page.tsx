"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RatingBadge } from "@/components/RatingBadge";
import { SortTh, useTableSort } from "@/components/SortTh";
import { Sparkline } from "@/components/Sparkline";
import { fetchJson } from "@/lib/fetch-json";
import { withBasePath } from "@/lib/static-mode";
import {
  formatCompact,
  formatMarketCap,
  formatNumber,
  formatPercent,
  formatPrice,
  signedClass,
} from "@/lib/format";
import { SECTORS } from "@/lib/universe";
import type { RegimeStatus, StrategyCandidate } from "@/lib/types";

type PageTab = "playbook" | "screener";
type ScenarioKey = "retest" | "runaway" | "fakeout";

interface Marker {
  x: number;
  y: number;
  boxX: number;
  boxY: number;
  boxW: number;
  color: string;
  label: string;
}

interface ScenarioConfig {
  id: ScenarioKey;
  buttonLabel: string;
  resistanceY: number;
  stopY: number;
  targetY: number;
  emaEndY: number;
  emaPath: string;
  pricePath: string;
  markers: Marker[];
  legend: Array<{ color: string; text: string }>;
}

const SCENARIOS: Record<ScenarioKey, ScenarioConfig> = {
  retest: {
    id: "retest",
    buttonLabel: "Scenario A: Classic Retest (100% Filled)",
    resistanceY: 175,
    stopY: 255,
    targetY: 60,
    emaEndY: 110,
    emaPath: "M 40 280 Q 250 255, 430 205 T 845 110",
    pricePath:
      "M 40 245 L 90 188 L 140 235 L 195 184 L 250 230 L 310 182 L 365 210 L 430 125 L 490 173 L 545 150 L 630 110 L 720 85 L 820 55",
    markers: [
      {
        x: 408,
        y: 152,
        boxX: 145,
        boxY: 82,
        boxW: 270,
        color: "#173049",
        label: "Tranche 1 (50%): Buy-Stop Fill ($100.30)",
      },
      {
        x: 490,
        y: 173,
        boxX: 465,
        boxY: 204,
        boxW: 280,
        color: "#1b7a4e",
        label: "Tranche 2 (50%): Retest Limit Fill ($100.10)",
      },
      {
        x: 820,
        y: 55,
        boxX: 545,
        boxY: 16,
        boxW: 260,
        color: "#c45c26",
        label: "Profit Target Reached (+2.5R to +3R)",
      },
    ],
    legend: [
      { color: "#a16207", text: "Resistance Ceiling ($100.00) → Becomes Support Floor" },
      { color: "#173049", text: "Tranche 1: Automated Buy-Stop Limit (50%)" },
      { color: "#1b7a4e", text: "Tranche 2: Pullback Retest Limit Order (50%)" },
      { color: "#b42318", text: "Hard Stop-Loss (-4% Below Blended Entry)" },
    ],
  },
  runaway: {
    id: "runaway",
    buttonLabel: "Scenario B: Runaway Rocket + High Tight Flag",
    resistanceY: 215,
    stopY: 280,
    targetY: 55,
    emaEndY: 95,
    emaPath: "M 40 305 Q 260 280, 440 205 T 845 95",
    pricePath:
      "M 40 275 L 95 225 L 150 265 L 210 222 L 270 260 L 330 220 L 395 135 L 450 118 L 505 134 L 560 116 L 615 130 L 680 80 L 820 50",
    markers: [
      {
        x: 358,
        y: 182,
        boxX: 95,
        boxY: 112,
        boxW: 270,
        color: "#173049",
        label: "Tranche 1 (50%): Caught Runaway Breakout!",
      },
      {
        x: 635,
        y: 114,
        boxX: 605,
        boxY: 166,
        boxW: 260,
        color: "#1b7a4e",
        label: "Tranche 2 (50%): High Tight Flag Entry",
      },
      {
        x: 820,
        y: 50,
        boxX: 540,
        boxY: 14,
        boxW: 260,
        color: "#c45c26",
        label: "Trail Stop Higher on Momentum Wave",
      },
    ],
    legend: [
      { color: "#a16207", text: "Original Base Resistance ($100.00)" },
      { color: "#173049", text: "Tranche 1: Buy-Stop Limit Captures Initial Surge" },
      { color: "#1b7a4e", text: "Tranche 2: Secondary Entry on 3–5 Day Tight Flag" },
      { color: "#b42318", text: "Trailing Stop-Loss Protects Open Profits" },
    ],
  },
  fakeout: {
    id: "fakeout",
    buttonLabel: "Scenario C: False Breakout (Stop-Loss Protection)",
    resistanceY: 155,
    stopY: 235,
    targetY: 55,
    emaEndY: 265,
    emaPath: "M 40 260 Q 250 235, 430 205 T 845 265",
    pricePath:
      "M 40 225 L 100 165 L 160 215 L 220 162 L 280 210 L 340 160 L 405 122 L 465 190 L 530 235 L 620 275 L 750 295",
    markers: [
      {
        x: 378,
        y: 138,
        boxX: 245,
        boxY: 74,
        boxW: 325,
        color: "#173049",
        label: "Tranche 1 (50%) Filled — Tranche 2 Never Triggered",
      },
      {
        x: 530,
        y: 235,
        boxX: 555,
        boxY: 168,
        boxW: 290,
        color: "#b42318",
        label: "Hard Stop-Loss Hit: Loss Capped to 0.5R!",
      },
    ],
    legend: [
      { color: "#a16207", text: "Resistance Ceiling ($100.00) — Failed to Hold" },
      { color: "#173049", text: "Only 50% Capital Exposed on Breakout" },
      { color: "#b42318", text: "Automated Stop-Loss Exits Before Deep Drawdown" },
    ],
  },
};

const WORKFLOW_STEPS = [
  {
    step: 1,
    title: "End-of-Day Chart Scan",
    bullets: [
      {
        lead: "Time Commitment:",
        body: "Spend 15–20 minutes after market close scanning Daily Candlestick charts.",
      },
      {
        lead: "Target Setup:",
        body: 'Liquid US stocks or ETFs (e.g., QQQ, SPY, large-caps) consolidating in a tight sideways box ("base") for 2+ weeks near a flat resistance ceiling.',
      },
      {
        lead: "3-Indicator Filter:",
        body: "Price must be above a rising 20-day EMA, near clear horizontal resistance, with quiet, contracting volume inside the base.",
      },
    ],
  },
  {
    step: 2,
    title: "Split-Entry Order Staging (50% / 50%)",
    bullets: [
      {
        lead: "Tranche 1 — Breakout Capture (50% Capital):",
        body: "Place an automated Buy-Stop Limit order just above resistance (e.g., Stop $100.25 / Limit $101.00) so you never miss a runaway stock.",
      },
      {
        lead: "Tranche 2 — Retest Entry (50% Capital):",
        body: "Keep half your capital ready for a standard Limit Buy order near the old resistance line ($100.00–$100.50) once the initial breakout closes strong on heavy volume.",
      },
    ],
  },
  {
    step: 3,
    title: "Automated Risk & Stop-Loss Guardrails",
    bullets: [
      {
        lead: "Hard Stop-Loss:",
        body: "Place an automated stop-loss 3% to 5% below your blended entry price (or just beneath the breakout candle's low / inside the prior box).",
      },
      {
        lead: "Invalidation Rule:",
        body: "If price closes back inside the old consolidation box, the thesis is broken—exit immediately without hesitation.",
      },
      {
        lead: "Earnings Blackout:",
        body: "Never hold a swing trade through a scheduled earnings release to avoid unhedgeable overnight gap risk.",
      },
    ],
  },
  {
    step: 4,
    title: "Secondary Flag & Profit Scaling",
    bullets: [
      {
        lead: "Missed Retest Backup (High Tight Flag):",
        body: 'If Tranche 1 runs away without pulling back, wait for a 3-to-5-day tight sideways pause ("flag") and deploy Tranche 2 via a Buy-Stop above the flag.',
      },
      {
        lead: "Holding Window:",
        body: "Hold 3 to 15 trading days to ride the momentum wave.",
      },
      {
        lead: "Profit Taking (1:2 to 1:3 R:R):",
        body: "Sell 50% of shares at +2R (2x risk) to lock in gains, move stop-loss to breakeven, and trail the rest toward +3R or the 20-day EMA.",
      },
    ],
  },
];

const UPGRADES = [
  {
    title: "1. Market Regime Filter (SPY / QQQ)",
    body: "Even great setups fail in downtrends. Only take new long breakouts when the broad market index (SPY or QQQ) is trading above its rising 20-day and 50-day moving averages. Sit in cash during broad market corrections.",
  },
  {
    title: "2. Relative Strength (RS) Selection",
    body: "Prioritize stocks holding near 52-week highs while the overall market pulls back. Stocks showing strong Relative Strength are institutional favorites and are far more likely to follow through after a breakout.",
  },
  {
    title: "3. ATR-Adjusted Stop Sizing",
    body: "Instead of a rigid 3%–5% stop for every ticker, check the 14-day Average True Range (ATR). Set your stop at least 1.0x to 1.5x ATR below support so normal daily volatility doesn't shake you out prematurely.",
  },
  {
    title: "4. Portfolio Heat Cap (Max 3–4 Trades)",
    body: "Limit total open risk across all active swing trades to 3%–4% of total account equity (e.g., max 3–4 positions at 1% risk each). Avoid holding multiple stocks in the exact same sector (e.g., 4 semiconductor stocks) to prevent correlated gap-downs.",
  },
  {
    title: "5. Tax-Advantaged Account Priority",
    body: "Because holding periods are 3–15 days, profits generate short-term capital gains. Whenever possible, execute active swing strategies inside a Roth IRA or Traditional IRA to eliminate tax drag and compound gains tax-free.",
  },
  {
    title: "6. Volume Dry-Up (VCP) Confirmation",
    body: 'Before the breakout occurs, look for volatility and volume to contract ("dry up") on the right side of the consolidation box. When sellers are exhausted, even moderate institutional buying triggers an explosive move.',
  },
];

const RISK_MATRIX = [
  {
    risk: "Missed Runaway Winners",
    impact: "Opportunity Cost",
    impactTone: "text-[var(--hold)] font-semibold",
    mitigation:
      "50% Buy-Stop Limit order catches immediate breakouts; High Tight Flag setup provides a structured secondary entry.",
  },
  {
    risk: 'False Breakouts ("Fakeouts")',
    impact: "Whipsaw Losses",
    impactTone: "text-[var(--down)] font-semibold",
    mitigation:
      "Only 50% capital is exposed on initial breakout; Buy-Stop Limit prevents overpaying on opening spikes; hard stop exits immediately if price re-enters the box.",
  },
  {
    risk: "Overnight Earnings Gaps",
    impact: "Slippage Past Stop",
    impactTone: "text-[var(--down)] font-semibold",
    mitigation:
      "Mandatory rule: Exit all swing positions at least 1–2 days before scheduled earnings announcements; cap single-sector exposure.",
  },
  {
    risk: "Short-Term Tax & Fee Drag",
    impact: "Reduced Net Yield",
    impactTone: "text-[var(--hold)] font-semibold",
    mitigation:
      "Trade in zero-commission brokerages; prioritize IRA/tax-sheltered accounts; enforce minimum 1:2 to 1:3 Risk-to-Reward ratio.",
  },
];

interface StrategyScreenerPayload {
  candidates: StrategyCandidate[];
  regimes?: RegimeStatus[];
  scanning: boolean;
  scannedCount: number;
  totalPoolCount: number;
  nextOffset?: number | null;
  currentSymbol: string | null;
  today: string;
  updatedAt: string | null;
}

export default function StrategyPage() {
  const [pageTab, setPageTab] = useState<PageTab>("playbook");
  const [scenario, setScenario] = useState<ScenarioKey>("retest");

  // Trade Planner & Calculator State
  const [plannedSymbol, setPlannedSymbol] = useState<string | null>(null);
  const [acctSize, setAcctSize] = useState("25000");
  const [riskPct, setRiskPct] = useState("1.0");
  const [resPrice, setResPrice] = useState("100.00");
  const [stopPct, setStopPct] = useState("4.0");

  // Screener State
  const [candidates, setCandidates] = useState<StrategyCandidate[]>([]);
  const [regimes, setRegimes] = useState<RegimeStatus[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scannedCount, setScannedCount] = useState(0);
  const [totalPoolCount, setTotalPoolCount] = useState(0);
  const [currentSymbol, setCurrentSymbol] = useState<string | null>(null);
  const [screenerInitialized, setScreenerInitialized] = useState(false);
  const [screenerLoading, setScreenerLoading] = useState(false);
  const [screenerError, setScreenerError] = useState<string | null>(null);

  // Screener Filter Controls
  const [query, setQuery] = useState("");
  const [sectorFilter, setSectorFilter] = useState("");
  const [maxBaseDepth, setMaxBaseDepth] = useState("10");
  const [maxDistToRes, setMaxDistToRes] = useState("3.5");
  const [maxVolRatio, setMaxVolRatio] = useState("0.95");
  const [hideEarningsRisk, setHideEarningsRisk] = useState(true);

  const scanRunIdRef = useRef(0);

  const loadScreener = useCallback(async (forceRefresh = false) => {
    const runId = ++scanRunIdRef.current;
    setScreenerLoading(true);
    setScanning(true);
    setScreenerError(null);
    setScannedCount(0);
    setCandidates([]);

    try {
      let offset: number | null = 0;
      const limit = 50;
      const bySymbol = new Map<string, StrategyCandidate>();

      while (offset !== null) {
        if (scanRunIdRef.current !== runId) return;
        const currentOffset: number = offset;
        const params = new URLSearchParams({
          offset: String(currentOffset),
          limit: String(limit),
        });
        if (forceRefresh) params.set("refresh", "1");

        const payload: StrategyScreenerPayload = await fetchJson<StrategyScreenerPayload>(
          `/api/strategy?${params.toString()}`,
          undefined,
          60000,
        );
        if (scanRunIdRef.current !== runId) return;

        if (payload.regimes?.length) {
          setRegimes(payload.regimes);
        }
        for (const item of payload.candidates ?? []) {
          bySymbol.set(item.symbol, item);
        }
        setCandidates(
          [...bySymbol.values()].sort((a, b) => b.setupScore - a.setupScore),
        );
        setScannedCount(payload.scannedCount ?? 0);
        setTotalPoolCount(payload.totalPoolCount ?? 0);
        setCurrentSymbol(payload.currentSymbol ?? null);
        setScreenerLoading(false);

        const next: number | null = payload.nextOffset ?? null;
        if (next === null || next <= currentOffset) {
          setScanning(false);
          offset = null;
        } else {
          setScanning(true);
          offset = next;
        }
      }
    } catch (err: unknown) {
      if (scanRunIdRef.current !== runId) return;
      setScreenerError(err instanceof Error ? err.message : "Failed to load DT-BRS candidates");
      setScanning(false);
    } finally {
      if (scanRunIdRef.current === runId) {
        setScreenerLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      scanRunIdRef.current += 1;
    };
  }, []);

  const handleOpenScreener = () => {
    setPageTab("screener");
    if (!screenerInitialized) {
      setScreenerInitialized(true);
      void loadScreener(false);
    }
  };

  const scanProgressPct =
    totalPoolCount > 0 ? Math.min(100, Math.round((scannedCount / totalPoolCount) * 100)) : 0;

  const filteredCandidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const depthLimit = Number.parseFloat(maxBaseDepth) || 10;
    const distLimit = Number.parseFloat(maxDistToRes) || 3.5;
    const volLimit = Number.parseFloat(maxVolRatio) || 0.95;

    return candidates.filter((c) => {
      if (q) {
        const hay = `${c.symbol} ${c.name} ${c.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (sectorFilter) {
        if (sectorFilter === "WATCH_PORT") {
          if (!c.isWatchlist && !c.isPortfolio) return false;
        } else if (c.sector !== sectorFilter) {
          return false;
        }
      }
      if (c.baseDepthPct > depthLimit) return false;
      if (c.distToResPct > distLimit || c.distToResPct < -0.75) return false;
      if (c.volRatio > volLimit) return false;
      if (hideEarningsRisk && c.daysToEarnings != null && c.daysToEarnings >= 0 && c.daysToEarnings <= 7) {
        return false;
      }
      return true;
    });
  }, [candidates, query, sectorFilter, maxBaseDepth, maxDistToRes, maxVolRatio, hideEarningsRisk]);

  const sort = useTableSort(filteredCandidates, "setupScore", "desc");

  const activeScenario = SCENARIOS[scenario];

  const calc = useMemo(() => {
    const acct = Math.max(0, Number.parseFloat(acctSize) || 0);
    const risk = Math.max(0, Number.parseFloat(riskPct) || 0);
    const res = Math.max(0, Number.parseFloat(resPrice) || 0);
    const stop = Math.max(0.1, Number.parseFloat(stopPct) || 1);

    const maxDollarRisk = acct * (risk / 100);
    const t1Stop = +(res * 1.0025).toFixed(2);
    const t1Limit = +(res * 1.01).toFixed(2);
    const t2Limit = +(res * 1.001).toFixed(2);
    const blendedEntry = +((t1Stop + t2Limit) / 2).toFixed(2);

    const stopPrice = +(blendedEntry * (1 - stop / 100)).toFixed(2);
    const riskPerShare = Math.max(0.01, blendedEntry - stopPrice);
    const totalShares = Math.floor(maxDollarRisk / riskPerShare);
    const halfShares = Math.floor(totalShares / 2);

    const target2R = +(blendedEntry + riskPerShare * 2).toFixed(2);
    const target3R = +(blendedEntry + riskPerShare * 3).toFixed(2);

    return {
      maxDollarRisk,
      t1Stop,
      t1Limit,
      t2Limit,
      blendedEntry,
      stopPrice,
      totalShares,
      halfShares,
      tranche2Shares: totalShares - halfShares,
      target2R,
      target3R,
      risk,
      stop,
    };
  }, [acctSize, riskPct, resPrice, stopPct]);

  const handlePlanTrade = (candidate: StrategyCandidate) => {
    setPlannedSymbol(candidate.symbol);
    setResPrice(candidate.resistance.toFixed(2));
  };

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      {/* Page Header */}
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 inline-block rounded border border-[var(--line)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-[var(--accent)] uppercase">
            Part-Time Swing Trading Playbook
          </div>
          <h1 className="serif text-3xl">
            The Dual-Tranche Breakout &amp; Retest Strategy (DT-BRS)
          </h1>
          <p className="mt-1 max-w-4xl text-sm muted">
            An automated, low-screen-time swing trading system that pairs initial breakout capture
            with high-probability pullback entries—eliminating FOMO while strictly capping downside
            risk.
          </p>
        </div>

        {/* Sub-page Tab Bar */}
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            className={pageTab === "playbook" ? "btn text-xs font-semibold" : "btn-ghost text-xs"}
            onClick={() => setPageTab("playbook")}
          >
            Playbook &amp; Calculator
          </button>
          <button
            type="button"
            className={pageTab === "screener" ? "btn text-xs font-semibold" : "btn-ghost text-xs"}
            onClick={handleOpenScreener}
          >
            Target Screener
            {screenerInitialized && (
              <span
                className={`ml-1.5 rounded-full px-1.5 py-0.2 text-[10px] ${
                  pageTab === "screener"
                    ? "bg-white/20 text-white"
                    : "bg-black/5 text-[var(--muted)]"
                }`}
              >
                {filteredCandidates.length}
              </span>
            )}
          </button>
          <a
            href={withBasePath("/DT_BRS_Backtest_1Y_Report.html")}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost text-xs"
          >
            1Y Backtest Report ↗
          </a>
        </div>
      </div>

      {pageTab === "screener" ? (
        <div>
          {/* Screening Rules & Market Regime Banner */}
          <div className="panel mb-5 p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-3xl">
                <h2 className="serif text-xl">DT-BRS Target Screener</h2>
                <p className="mt-1 text-xs muted">
                  Automatically scans liquid US equities and ETFs against the two core DT-BRS setup
                  rules:
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
                  <li className="muted">
                    <strong className="text-[var(--ink)]">2+ Week Tight Consolidation Base:</strong>{" "}
                    Liquid US stocks or ETFs (e.g., QQQ, SPY, large-caps) consolidating in a tight
                    sideways box (&ldquo;base&rdquo;) for 2+ weeks near a flat resistance ceiling.
                  </li>
                  <li className="muted">
                    <strong className="text-[var(--ink)]">3-Indicator Technical Filter:</strong>{" "}
                    Price must be above a rising <strong>20-day EMA</strong>, near clear{" "}
                    <strong>horizontal resistance</strong>, with quiet, contracting{" "}
                    <strong>volume</strong> inside the base.
                  </li>
                </ol>
              </div>

              {/* Market Regime Status (SPY / QQQ) */}
              {regimes.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  {regimes.map((r) => (
                    <div
                      key={r.symbol}
                      className="rounded border border-[var(--line)] bg-[#f9f6ef] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <Link href={`/stock/${r.symbol}`} className="font-bold text-[var(--ink)]">
                          {r.symbol}
                        </Link>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            r.bullish
                              ? "bg-[#1b7a4e]/15 text-[#1b7a4e]"
                              : "bg-[#a16207]/15 text-[#a16207]"
                          }`}
                        >
                          {r.bullish ? "Bullish Regime" : "Mixed / Caution"}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] muted">
                        Price <strong className="text-[var(--ink)]">${formatNumber(r.price)}</strong>{" "}
                        · 20-EMA{" "}
                        <strong className="text-[var(--ink)]">${formatNumber(r.ema20)}</strong> (
                        {r.emaSlopePct >= 0 ? "+" : ""}
                        {formatNumber(r.emaSlopePct)}%) · 50-SMA{" "}
                        <strong className="text-[var(--ink)]">${formatNumber(r.sma50)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Screener Filter Controls */}
          <div className="panel mb-5 p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase muted">
                  Symbol / Name
                </label>
                <input
                  type="text"
                  className="input text-xs"
                  placeholder="Search ticker or name…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase muted">
                  Sector / Universe
                </label>
                <select
                  className="select text-xs"
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                >
                  <option value="">All Liquid US &amp; ETFs</option>
                  <option value="ETF">ETFs Only (SPY, QQQ, Sector ETFs)</option>
                  <option value="WATCH_PORT">My Watchlist &amp; Portfolio</option>
                  {SECTORS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase muted">
                  Max 2-Wk Base Depth
                </label>
                <select
                  className="select text-xs"
                  value={maxBaseDepth}
                  onChange={(e) => setMaxBaseDepth(e.target.value)}
                >
                  <option value="6">≤ 6% (Ultra-Tight Box)</option>
                  <option value="8">≤ 8% (Tight Base)</option>
                  <option value="10">≤ 10% (Standard Base)</option>
                  <option value="12">≤ 12% (Moderate Base)</option>
                  <option value="15">≤ 15% (Wide Base)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase muted">
                  Max Distance to Resistance
                </label>
                <select
                  className="select text-xs"
                  value={maxDistToRes}
                  onChange={(e) => setMaxDistToRes(e.target.value)}
                >
                  <option value="1.5">≤ 1.5% (Imminent Breakout)</option>
                  <option value="2.5">≤ 2.5% (Near Ceiling)</option>
                  <option value="3.5">≤ 3.5% (Standard Proximity)</option>
                  <option value="5.0">≤ 5.0% (Upper Half of Box)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase muted">
                  Base Volume Contraction
                </label>
                <select
                  className="select text-xs"
                  value={maxVolRatio}
                  onChange={(e) => setMaxVolRatio(e.target.value)}
                >
                  <option value="0.75">≤ 0.75x 50d Avg (Strong VCP Dry-Up)</option>
                  <option value="0.85">≤ 0.85x 50d Avg (Quiet Base)</option>
                  <option value="0.95">≤ 0.95x 50d Avg (Contracting Vol)</option>
                  <option value="1.05">≤ 1.05x 50d Avg (Normal / Quiet)</option>
                </select>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hideEarningsRisk}
                  onChange={(e) => setHideEarningsRisk(e.target.checked)}
                />
                <span>
                  Enforce <strong>Earnings Blackout Rule</strong> (exclude stocks reporting within 7
                  days)
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <span className="muted">
                  Analyzed <strong className="text-[var(--ink)]">{scannedCount}</strong> of{" "}
                  <strong className="text-[var(--ink)]">{totalPoolCount}</strong> liquid tickers ·{" "}
                  <strong className="text-[var(--ink)]">{filteredCandidates.length}</strong>{" "}
                  matching setups
                </span>
                <button
                  type="button"
                  className="btn-ghost text-xs py-1 px-2.5"
                  onClick={() => loadScreener(true)}
                  disabled={screenerLoading || scanning}
                >
                  {scanning ? `Scanning (${scanProgressPct}%)…` : "Refresh"}
                </button>
              </div>
            </div>

            {scanning && (
              <div className="mt-3 rounded border border-[var(--line)] bg-[#f9f6ef] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ink)]">
                    Scanning all {totalPoolCount || 999} liquid tickers
                    {currentSymbol ? ` (${currentSymbol})` : ""}…
                  </span>
                  <span className="font-semibold text-[var(--navy)]">
                    {scannedCount} / {totalPoolCount || 999} ({scanProgressPct}%)
                  </span>
                </div>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full bg-[#e4dccb]"
                  role="progressbar"
                  aria-valuenow={scanProgressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full bg-[var(--navy)] transition-all duration-300 ease-out"
                    style={{ width: `${scanProgressPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Inline Quick Trade Calculator when a candidate is selected */}
          <div className="panel mb-5 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-semibold text-[var(--ink)]">
                  DT-BRS Split-Entry Order Calculator
                </span>
                {plannedSymbol ? (
                  <span className="ml-2 rounded bg-[var(--accent)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">
                    Loaded: {plannedSymbol} (Resistance ${resPrice})
                  </span>
                ) : (
                  <span className="ml-2 muted">
                    Click &ldquo;Plan Trade&rdquo; on any row below to load its resistance ceiling.
                  </span>
                )}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold muted">
                  Account Balance ($)
                </label>
                <input
                  type="number"
                  className="input text-xs"
                  value={acctSize}
                  step="1000"
                  onChange={(e) => setAcctSize(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold muted">
                  Max Account Risk (%)
                </label>
                <input
                  type="number"
                  className="input text-xs"
                  value={riskPct}
                  step="0.25"
                  max="5"
                  onChange={(e) => setRiskPct(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold muted">
                  Resistance Ceiling ($)
                </label>
                <input
                  type="number"
                  className="input text-xs"
                  value={resPrice}
                  step="0.50"
                  onChange={(e) => {
                    setResPrice(e.target.value);
                    setPlannedSymbol(null);
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold muted">
                  Stop-Loss Below Entry (%)
                </label>
                <input
                  type="number"
                  className="input text-xs"
                  value={stopPct}
                  step="0.5"
                  onChange={(e) => setStopPct(e.target.value)}
                />
              </div>
            </div>
            <div className="mt-3 grid gap-3 rounded border border-[var(--line)] bg-[#f9f6ef] p-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="border-l-4 border-[var(--navy)] pl-2.5">
                <div className="text-[10px] font-semibold uppercase muted">
                  Tranche 1 (50% Breakout)
                </div>
                <div className="text-base font-bold text-[var(--ink)]">
                  {calc.halfShares} Shares @ Stop ${formatNumber(calc.t1Stop)}
                </div>
                <div className="text-[11px] muted">Limit ${formatNumber(calc.t1Limit)}</div>
              </div>
              <div className="border-l-4 border-[var(--up)] pl-2.5">
                <div className="text-[10px] font-semibold uppercase muted">
                  Tranche 2 (50% Retest)
                </div>
                <div className="text-base font-bold text-[var(--ink)]">
                  {calc.tranche2Shares} Shares @ Limit ${formatNumber(calc.t2Limit)}
                </div>
                <div className="text-[11px] muted">
                  Blended Avg: ~${formatNumber(calc.blendedEntry)}
                </div>
              </div>
              <div className="border-l-4 border-[var(--down)] pl-2.5">
                <div className="text-[10px] font-semibold uppercase muted">
                  Hard Stop-Loss (-{calc.stop}%)
                </div>
                <div className="text-base font-bold text-[var(--down)]">
                  ${formatNumber(calc.stopPrice)}
                </div>
                <div className="text-[11px] muted">
                  Max Risk: ${formatNumber(calc.maxDollarRisk)} ({calc.risk}%)
                </div>
              </div>
              <div className="border-l-4 border-[var(--accent)] pl-2.5">
                <div className="text-[10px] font-semibold uppercase muted">
                  Profit Targets (2R / 3R)
                </div>
                <div className="text-base font-bold text-[var(--up)]">
                  ${formatNumber(calc.target2R)} / ${formatNumber(calc.target3R)}
                </div>
                <div className="text-[11px] muted">Scale 50% at 2R, trail to 3R</div>
              </div>
            </div>
          </div>

          {screenerError && (
            <div className="mb-4 text-sm text-[var(--down)]">{screenerError}</div>
          )}

          {/* Screened Candidates Table */}
          <div className="panel overflow-x-auto">
            <table className="table-grid">
              <thead>
                <tr>
                  <SortTh
                    label="Symbol"
                    column="symbol"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="Setup Score"
                    column="setupScore"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="Trend"
                    column="sparklineChange"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="Quant"
                    column="quantRating"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="Price"
                    column="price"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="Resistance"
                    column="distToResPct"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="20-Day EMA"
                    column="emaSlopePct"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="2-Wk Base"
                    column="baseDepthPct"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <SortTh
                    label="Vol Ratio"
                    column="volRatio"
                    sortKey={sort.sortKey}
                    sortDir={sort.sortDir}
                    onSort={sort.toggle}
                  />
                  <th>Split-Entry Plan</th>
                </tr>
              </thead>
              <tbody>
                {sort.rows.map((row) => (
                  <tr
                    key={row.symbol}
                    className={plannedSymbol === row.symbol ? "bg-[#f3ebe0]" : undefined}
                  >
                    <td>
                      <div className="flex items-center gap-1.5">
                        <Link href={`/stock/${row.symbol}`} className="ticker">
                          {row.symbol}
                        </Link>
                        {row.quoteType === "ETF" && (
                          <span className="rounded bg-[#102033]/10 px-1 py-0.2 text-[9px] font-semibold tracking-wider text-[var(--navy)] uppercase">
                            ETF
                          </span>
                        )}
                        {row.isPortfolio && (
                          <span className="rounded bg-[var(--accent)]/15 px-1 py-0.2 text-[9px] font-semibold tracking-wider text-[var(--accent)] uppercase">
                            PORT
                          </span>
                        )}
                        {row.isWatchlist && (
                          <span className="rounded bg-[#173049]/15 px-1 py-0.2 text-[9px] font-semibold tracking-wider text-[#173049] uppercase">
                            WATCH
                          </span>
                        )}
                      </div>
                      <div className="max-w-[180px] truncate text-xs muted" title={row.name}>
                        {row.name}
                      </div>
                      <div className="text-[11px] muted">
                        {row.sector}
                        {row.marketCap ? ` · ${formatMarketCap(row.marketCap)}` : ""}
                        {row.daysToEarnings != null &&
                          row.daysToEarnings >= 0 &&
                          row.daysToEarnings <= 14 && (
                            <span className="ml-1.5 font-semibold text-[var(--down)]">
                              · Earn in {row.daysToEarnings}d
                            </span>
                          )}
                      </div>
                    </td>

                    <td>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-xs font-bold ${
                            row.setupScore >= 75
                              ? "bg-[#1b7a4e]/15 text-[#1b7a4e]"
                              : row.setupScore >= 60
                                ? "bg-[#173049]/15 text-[#173049]"
                                : "bg-[#efe0b4] text-[#6b4f00]"
                          }`}
                        >
                          {row.setupScore} / 100
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] muted">
                        {row.ceilingTouches} ceiling {row.ceilingTouches === 1 ? "test" : "tests"}
                      </div>
                    </td>

                    <td className="spark-cell">
                      <Sparkline values={row.sparkline} />
                    </td>

                    <td>
                      <RatingBadge rating={row.quantRating} />
                    </td>

                    <td>
                      <div className="font-semibold text-[var(--ink)]">
                        {formatPrice(row.price)}
                      </div>
                      <div className={`text-xs ${signedClass(row.changePercent)}`}>
                        {formatPercent(row.changePercent)}
                      </div>
                    </td>

                    <td>
                      <div className="font-semibold text-[var(--ink)]">
                        {formatPrice(row.resistance)}
                      </div>
                      <div className="text-[11px] font-medium text-[var(--accent)]">
                        {row.distToResPct <= 0
                          ? `Breaking out (+${formatNumber(Math.abs(row.distToResPct))}%)`
                          : `${formatNumber(row.distToResPct)}% below ceiling`}
                      </div>
                    </td>

                    <td>
                      <div className="font-medium text-[var(--ink)]">
                        {formatPrice(row.ema20)}
                      </div>
                      <div className="text-[11px] text-[#1b7a4e]">
                        Rising +{formatNumber(row.emaSlopePct)}% (5d)
                      </div>
                    </td>

                    <td>
                      <div className="font-medium text-[var(--ink)]">
                        {formatNumber(row.baseDepthPct)}% box
                      </div>
                      <div className="text-[11px] muted">
                        Floor {formatPrice(row.support)}
                      </div>
                    </td>

                    <td>
                      <div
                        className={`font-semibold ${
                          row.volRatio <= 0.8 ? "text-[#1b7a4e]" : "text-[var(--ink)]"
                        }`}
                      >
                        {formatNumber(row.volRatio)}x
                      </div>
                      <div className="text-[11px] muted">
                        {row.avgVolume ? `${formatCompact(row.avgVolume)} avg` : "vs 50d vol"}
                      </div>
                    </td>

                    <td>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] leading-tight">
                          <div>
                            <span className="font-semibold text-[var(--navy)]">T1 Stop:</span> $
                            {formatNumber(row.t1Stop)}
                          </div>
                          <div>
                            <span className="font-semibold text-[#1b7a4e]">T2 Retest:</span> $
                            {formatNumber(row.t2Limit)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={
                            plannedSymbol === row.symbol
                              ? "btn text-[11px] py-1 px-2"
                              : "btn-ghost text-[11px] py-1 px-2"
                          }
                          onClick={() => handlePlanTrade(row)}
                        >
                          {plannedSymbol === row.symbol ? "Loaded" : "Plan Trade"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!sort.rows.length && !screenerLoading && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-sm muted">
                      No setups match the current filter thresholds. Try loosening Base Depth or
                      Distance to Resistance.
                    </td>
                  </tr>
                )}
                {screenerLoading && !sort.rows.length && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-sm muted">
                      Scanning daily charts for DT-BRS consolidation bases…
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div>
          {/* Interactive Price Action & Execution Blueprint */}
          <div className="panel mb-6 p-5">
            <div className="mb-4">
              <h2 className="serif text-xl">Interactive Price Action &amp; Execution Blueprint</h2>
              <p className="mt-0.5 text-xs muted">
                Switch scenarios to see how the 50/50 Split-Entry handles pullbacks, runaway
                rockets, and failed fakeouts.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(Object.keys(SCENARIOS) as ScenarioKey[]).map((key) => {
                  const item = SCENARIOS[key];
                  const active = scenario === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={active ? "btn text-xs font-semibold" : "btn-ghost text-xs"}
                      onClick={() => setScenario(key)}
                    >
                      {item.buttonLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-hidden rounded border border-[var(--line)] bg-[#f9f6ef]">
              <svg
                viewBox="0 0 920 355"
                className="block h-auto max-h-[380px] w-full"
                role="img"
                aria-label={activeScenario.buttonLabel}
              >
                {/* Consolidation Base Box */}
                <rect
                  x={40}
                  y={activeScenario.resistanceY}
                  width={315}
                  height={activeScenario.stopY - activeScenario.resistanceY - 6}
                  fill="rgba(23, 48, 73, 0.06)"
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                />
                <text
                  x={48}
                  y={activeScenario.stopY + 15}
                  fill="#6b6458"
                  fontSize={11}
                  fontWeight={600}
                >
                  Sideways Consolidation Base (2+ Weeks)
                </text>

                {/* Target Line */}
                <line
                  x1={355}
                  y1={activeScenario.targetY}
                  x2={890}
                  y2={activeScenario.targetY}
                  stroke="#c45c26"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
                <text
                  x={360}
                  y={activeScenario.targetY - 8}
                  fill="#c45c26"
                  fontSize={11}
                  fontWeight={700}
                >
                  Profit Target (+2.5R)
                </text>

                {/* Resistance / Support Line */}
                <line
                  x1={30}
                  y1={activeScenario.resistanceY}
                  x2={890}
                  y2={activeScenario.resistanceY}
                  stroke="#a16207"
                  strokeWidth={2}
                  strokeDasharray="8 4"
                />
                <text
                  x={40}
                  y={activeScenario.resistanceY - 8}
                  fill="#a16207"
                  fontSize={11.5}
                  fontWeight={700}
                >
                  Resistance Ceiling / New Support Floor
                </text>

                {/* Stop Loss Line */}
                <line
                  x1={340}
                  y1={activeScenario.stopY}
                  x2={890}
                  y2={activeScenario.stopY}
                  stroke="#b42318"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                />
                <text
                  x={765}
                  y={activeScenario.stopY - 8}
                  fill="#b42318"
                  fontSize={11}
                  fontWeight={700}
                >
                  Automated Stop-Loss
                </text>

                {/* Optional High Tight Flag Box */}
                {scenario === "runaway" && (
                  <>
                    <rect
                      x={440}
                      y={108}
                      width={185}
                      height={34}
                      rx={4}
                      fill="rgba(27, 122, 78, 0.1)"
                      stroke="#1b7a4e"
                      strokeDasharray="4 3"
                    />
                    <text x={450} y={101} fill="#1b7a4e" fontSize={11} fontWeight={700}>
                      High Tight Flag (3–5 Days)
                    </text>
                  </>
                )}

                {/* 20-Day EMA */}
                <path
                  d={activeScenario.emaPath}
                  fill="none"
                  stroke="#6b6458"
                  strokeWidth={2}
                  strokeDasharray="3 3"
                />
                <text
                  x={852}
                  y={activeScenario.emaEndY + 4}
                  fill="#6b6458"
                  fontSize={11}
                  fontWeight={600}
                >
                  20-EMA
                </text>

                {/* Price Action Line */}
                <path
                  d={activeScenario.pricePath}
                  fill="none"
                  stroke="#1c1915"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Callout Leader Lines & Markers */}
                {activeScenario.markers.map((m, idx) => {
                  const boxH = 24;
                  const anchorX = Math.max(m.boxX + 16, Math.min(m.x, m.boxX + m.boxW - 16));
                  const anchorY = m.boxY + boxH / 2 < m.y ? m.boxY + boxH : m.boxY;
                  return (
                    <g key={idx}>
                      <line
                        x1={m.x}
                        y1={m.y}
                        x2={anchorX}
                        y2={anchorY}
                        stroke={m.color}
                        strokeWidth={1.25}
                        strokeDasharray="2 2"
                      />
                      <circle
                        cx={m.x}
                        cy={m.y}
                        r={6.5}
                        fill={m.color}
                        stroke="#fffcf7"
                        strokeWidth={2}
                      />
                      <rect
                        x={m.boxX}
                        y={m.boxY}
                        width={m.boxW}
                        height={boxH}
                        rx={4}
                        fill="#fffcf7"
                        stroke={m.color}
                        strokeWidth={1.3}
                      />
                      <text
                        x={m.boxX + 10}
                        y={m.boxY + 16}
                        fill="#1c1915"
                        fontSize={11.5}
                        fontWeight={600}
                      >
                        {m.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-3 flex flex-wrap gap-5 text-xs muted">
              {activeScenario.legend.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.text}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 4-Step Execution Workflow */}
          <div className="mb-6">
            <h2 className="serif mb-3 text-xl">Core 4-Step Execution Workflow (15–20 Mins/Day)</h2>
            <div className="flex flex-col gap-3">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="panel p-5">
                  <h3 className="mb-2.5 flex items-center gap-2.5 text-base font-semibold">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--navy)] text-xs font-bold text-[#f4efe6]">
                      {item.step}
                    </span>
                    <span>{item.title}</span>
                  </h3>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm">
                    {item.bullets.map((bullet, idx) => (
                      <li key={idx} className="muted leading-relaxed">
                        <strong className="text-[var(--ink)]">{bullet.lead}</strong> {bullet.body}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Position Sizing & Order Calculator */}
          <div className="panel mb-6 p-5">
            <h2 className="serif text-xl">Interactive DT-BRS Trade Planner &amp; Risk Calculator</h2>
            <p className="mt-0.5 mb-4 text-xs muted">
              Adjust your account size, risk tolerance, and resistance level to generate exact
              Dual-Tranche order prices and share counts.
            </p>

            <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold muted">
                  Account Balance ($)
                </label>
                <input
                  type="number"
                  className="input text-sm"
                  value={acctSize}
                  step="1000"
                  onChange={(e) => setAcctSize(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold muted">
                  Max Account Risk per Trade (%)
                </label>
                <input
                  type="number"
                  className="input text-sm"
                  value={riskPct}
                  step="0.25"
                  max="5"
                  onChange={(e) => setRiskPct(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold muted">
                  Resistance Ceiling Price ($)
                </label>
                <input
                  type="number"
                  className="input text-sm"
                  value={resPrice}
                  step="0.50"
                  onChange={(e) => setResPrice(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold muted">
                  Stop-Loss Distance Below Blended Entry (%)
                </label>
                <input
                  type="number"
                  className="input text-sm"
                  value={stopPct}
                  step="0.5"
                  onChange={(e) => setStopPct(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 rounded border border-[var(--line)] bg-[#f9f6ef] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="border-l-4 border-[var(--navy)] pl-3">
                <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                  Tranche 1 (50% Breakout)
                </div>
                <div className="mt-0.5 text-xl font-bold text-[var(--ink)]">
                  {calc.halfShares} Shares
                </div>
                <div className="text-xs muted">
                  Buy-Stop ${formatNumber(calc.t1Stop)} / Limit ${formatNumber(calc.t1Limit)}
                </div>
              </div>

              <div className="border-l-4 border-[var(--up)] pl-3">
                <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                  Tranche 2 (50% Retest)
                </div>
                <div className="mt-0.5 text-xl font-bold text-[var(--ink)]">
                  {calc.tranche2Shares} Shares
                </div>
                <div className="text-xs muted">Limit Buy near ${formatNumber(calc.t2Limit)}</div>
              </div>

              <div className="border-l-4 border-[var(--down)] pl-3">
                <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                  Hard Stop-Loss ({calc.stop}%)
                </div>
                <div className="mt-0.5 text-xl font-bold text-[var(--down)]">
                  ${formatNumber(calc.stopPrice)}
                </div>
                <div className="text-xs muted">
                  Max Risk: ${formatNumber(calc.maxDollarRisk)} ({calc.risk}%)
                </div>
              </div>

              <div className="border-l-4 border-[var(--accent)] pl-3">
                <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                  Profit Targets (2R / 3R)
                </div>
                <div className="mt-0.5 text-xl font-bold text-[var(--up)]">
                  ${formatNumber(calc.target2R)} / ${formatNumber(calc.target3R)}
                </div>
                <div className="text-xs muted">
                  Blended Avg Entry: ~${formatNumber(calc.blendedEntry)}
                </div>
              </div>
            </div>
          </div>

          {/* Strategic Upgrades */}
          <div className="mb-6">
            <h2 className="serif mb-3 text-xl">
              Strategic Upgrades to Strengthen Edge &amp; Reduce Risk
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {UPGRADES.map((item) => (
                <div
                  key={item.title}
                  className="panel border-l-4 border-l-[var(--accent)] p-5"
                >
                  <h3 className="mb-2 text-sm font-bold text-[var(--navy)]">{item.title}</h3>
                  <p className="text-sm leading-relaxed muted">{item.body}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Risk vs Mitigation Matrix */}
          <div className="panel mb-6 overflow-x-auto">
            <div className="border-b border-[var(--line)] px-5 py-4">
              <h2 className="serif text-xl">Risk &amp; Trade-Off Control Matrix</h2>
            </div>
            <table className="table-grid">
              <thead>
                <tr>
                  <th>Strategy Risk / Trade-Off</th>
                  <th>Impact on Trader</th>
                  <th>DT-BRS Built-In Mitigation Rule</th>
                </tr>
              </thead>
              <tbody>
                {RISK_MATRIX.map((row) => (
                  <tr key={row.risk}>
                    <td className="font-semibold text-[var(--ink)]">{row.risk}</td>
                    <td className={row.impactTone}>{row.impact}</td>
                    <td className="muted">{row.mitigation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs muted">
        Disclaimer: This educational playbook organizes trading methodology concepts into a
        structured visual framework and does not constitute personalized financial or investment
        advice. Always verify order types and risk parameters with your brokerage before trading.
      </p>
    </div>
  );
}
