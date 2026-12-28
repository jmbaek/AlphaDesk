"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SortTh, useTableSort } from "@/components/SortTh";
import { Sparkline } from "@/components/Sparkline";
import { fetchJson } from "@/lib/fetch-json";
import {
  formatDateTime,
  formatNumber,
  formatPercent,
  formatPrice,
  signedClass,
} from "@/lib/format";
import type { BondLiveQuote, TreasuryRate } from "@/lib/types";

type RoleKey = "all" | "core" | "safety" | "income" | "diversifier";
type AccountFilter = "all" | "tax-advantaged" | "taxable";
type ModelPortfolioKey = "simple-core" | "balanced-income" | "tax-aware";

interface BondEtfItem {
  rank: number;
  symbol: string;
  name: string;
  category: string;
  role: Exclude<RoleKey, "all">;
  roleLabel: string;
  expenseRatio: number; // percent, e.g., 0.03
  durationYrs: number;
  durationDisplay: string;
  yieldPct: number; // midpoint percent for calculations/sorting
  yieldDisplay: string;
  isTaxExemptFederal?: boolean;
  isStateTaxExempt?: boolean;
  bestAccount: string;
  accountType: "tax-advantaged" | "taxable" | "either";
  summary: string;
  keyNote?: string;
}

const BOND_ETFS: BondEtfItem[] = [
  {
    rank: 1,
    symbol: "BND",
    name: "Vanguard Total Bond Market ETF",
    category: "Core U.S. Aggregate",
    role: "core",
    roleLabel: "Core Foundations",
    expenseRatio: 0.03,
    durationYrs: 5.7,
    durationDisplay: "~5.7 yrs",
    yieldPct: 5.08,
    yieldDisplay: "~5.08%",
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      "The classic, ultra-cheap one-stop shop for U.S. investment-grade bonds, holding over 11,000 securities across Treasuries, agency mortgage-backed securities (MBS), and corporate debt. Ideal if you want passive, market-weighted exposure.",
  },
  {
    rank: 2,
    symbol: "FBND",
    name: "Fidelity Total Bond ETF",
    category: "Active Core-Plus",
    role: "core",
    roleLabel: "Core Foundations",
    expenseRatio: 0.36,
    durationYrs: 6.0,
    durationDisplay: "~6.0 yrs",
    yieldPct: 5.05,
    yieldDisplay: "~4.8%–5.3%",
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      'An actively managed "core-plus" alternative to BND. Its managers can opportunistically allocate up to 20% into high-yield, bank loans, and emerging-market debt to generate extra yield and excess return over the Bloomberg U.S. Aggregate Index.',
  },
  {
    rank: 3,
    symbol: "VGIT",
    name: "Vanguard Intermediate-Term Treasury ETF",
    category: "Intermediate Treasuries",
    role: "safety",
    roleLabel: "Safety & Inflation",
    expenseRatio: 0.03,
    durationYrs: 4.8,
    durationDisplay: "~4.8 yrs",
    yieldPct: 5.04,
    yieldDisplay: "~5.04%",
    isStateTaxExempt: true,
    bestAccount: "Either (State tax-exempt)",
    accountType: "either",
    summary:
      "Pure U.S. government credit quality with maturities between 3 and 10 years. Because it carries virtually zero default risk, it acts as reliable ballast when stock markets sell off.",
    keyNote: "Interest is exempt from state and local income taxes.",
  },
  {
    rank: 4,
    symbol: "VCIT",
    name: "Vanguard Intermediate-Term Corporate Bond ETF",
    category: "Inv.-Grade Corporate",
    role: "income",
    roleLabel: "Income Boosters",
    expenseRatio: 0.03,
    durationYrs: 5.9,
    durationDisplay: "~5.9 yrs",
    yieldPct: 5.9,
    yieldDisplay: "~5.90%",
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      "Targets investment-grade corporate bonds maturing in 5 to 10 years. Delivers a meaningful yield premium over Treasuries without dipping into junk-rated debt, though prices can dip during economic downturns if credit spreads widen.",
  },
  {
    rank: 5,
    symbol: "SCHP",
    name: "Schwab U.S. TIPS ETF",
    category: "Inflation-Protected (TIPS)",
    role: "safety",
    roleLabel: "Safety & Inflation",
    expenseRatio: 0.03,
    durationYrs: 6.3,
    durationDisplay: "~6.3 yrs",
    yieldPct: 4.89,
    yieldDisplay: "~4.89% (TTM)",
    isStateTaxExempt: true,
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      "Holds U.S. Treasury Inflation-Protected Securities across the maturity curve. If inflation surprises to the upside over the next decade, the principal value adjusts upward with CPI.",
    keyNote:
      'Best held in a tax-advantaged account to avoid paying taxes on non-cash inflation adjustments ("phantom income").',
  },
  {
    rank: 6,
    symbol: "VMBS",
    name: "Vanguard Mortgage-Backed Securities ETF",
    category: "Agency MBS",
    role: "safety",
    roleLabel: "Safety & Inflation",
    expenseRatio: 0.03,
    durationYrs: 5.5,
    durationDisplay: "~5–6 yrs",
    yieldPct: 4.5,
    yieldDisplay: "~4.50%",
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      "Focuses on agency-backed mortgage pools (Fannie Mae, Freddie Mac, Ginnie Mae). Offers government-level credit quality with a yield pickup over Treasuries, though prepayment risk can cap upside if interest rates plunge.",
  },
  {
    rank: 7,
    symbol: "VTEB",
    name: "Vanguard Tax-Exempt Bond ETF",
    category: "Municipal Bonds",
    role: "diversifier",
    roleLabel: "Diversifiers",
    expenseRatio: 0.03,
    durationYrs: 6.0,
    durationDisplay: "~6.0 yrs",
    yieldPct: 3.8,
    yieldDisplay: "~3.6%–4.0% (Tax-free)",
    isTaxExemptFederal: true,
    bestAccount: "Taxable Only",
    accountType: "taxable",
    summary:
      "Spreads across more than 10,000 investment-grade municipal bonds. Interest is exempt from federal income tax, making it a strong choice for taxable brokerage accounts if you are in the 24% federal tax bracket or higher.",
    keyNote: "Do not hold in an IRA/401(k)—tax-free interest wastes tax-advantaged space.",
  },
  {
    rank: 8,
    symbol: "BNDX",
    name: "Vanguard Total International Bond ETF",
    category: "Int'l Developed (Hedged)",
    role: "diversifier",
    roleLabel: "Diversifiers",
    expenseRatio: 0.07,
    durationYrs: 6.5,
    durationDisplay: "~6.5 yrs",
    yieldPct: 3.78,
    yieldDisplay: "~3.78%",
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      "Diversifies into non-U.S. investment-grade government and corporate debt while hedging out foreign currency fluctuations. Reduces reliance on U.S. interest rate policy alone.",
  },
  {
    rank: 9,
    symbol: "JAAA",
    name: "Janus Henderson AAA CLO ETF",
    category: "Floating-Rate AAA CLOs",
    role: "diversifier",
    roleLabel: "Diversifiers",
    expenseRatio: 0.2,
    durationYrs: 0.2,
    durationDisplay: "< 0.3 yrs",
    yieldPct: 4.91,
    yieldDisplay: "~4.91%",
    bestAccount: "Either",
    accountType: "either",
    summary:
      "Invests in the highest-rated (AAA) floating-rate collateralized loan obligations. Because rates reset continuously, it has virtually no interest-rate sensitivity and very low price volatility. Works well as a stabilizer alongside intermediate-term bonds, though its yield will drift lower if the Fed cuts short-term rates.",
  },
  {
    rank: 10,
    symbol: "USHY",
    name: "iShares Broad USD High Yield Corporate Bond ETF",
    category: "High-Yield Corporate",
    role: "income",
    roleLabel: "Income Boosters",
    expenseRatio: 0.08,
    durationYrs: 3.1,
    durationDisplay: "~3.1 yrs",
    yieldPct: 8.0,
    yieldDisplay: "~8.00%",
    bestAccount: "IRA / 401(k)",
    accountType: "tax-advantaged",
    summary:
      "Holds nearly 1,900 below-investment-grade corporate bonds at a rock-bottom 0.08% fee. Offers the highest income on this list, but behaves partly like stocks during recessions—best used as a modest satellite position (5%–15% of your bond sleeve).",
  },
];

const ROLE_SECTIONS: Array<{
  id: Exclude<RoleKey, "all">;
  step: number;
  title: string;
  subtitle: string;
  accentColor: string;
}> = [
  {
    id: "core",
    step: 1,
    title: "Core Foundations (Anchor Your Fixed Income)",
    subtitle: "Broad investment-grade anchors spanning Treasuries, MBS, and corporate debt.",
    accentColor: "#173049",
  },
  {
    id: "safety",
    step: 2,
    title: "Safety & Inflation Defense",
    subtitle: "Government-backed ballast for equity drawdowns and unexpected CPI surges.",
    accentColor: "#1b7a4e",
  },
  {
    id: "income",
    step: 3,
    title: "Income & Yield Boosters",
    subtitle: "Corporate credit sleeves delivering meaningful yield pickup over Treasuries.",
    accentColor: "#c45c26",
  },
  {
    id: "diversifier",
    step: 4,
    title: "Diversifiers & Volatility Dampeners",
    subtitle: "Floating-rate CLOs, currency-hedged global debt, and federally tax-free munis.",
    accentColor: "#6d28d9",
  },
];

interface ModelPortfolio {
  id: ModelPortfolioKey;
  title: string;
  accountBadge: string;
  description: string;
  allocations: Array<{ symbol: string; weightPct: number; roleNote: string }>;
}

const MODEL_PORTFOLIOS: Record<ModelPortfolioKey, ModelPortfolio> = {
  "simple-core": {
    id: "simple-core",
    title: "Simple Core + Inflation Shield",
    accountBadge: "Tax-Advantaged Account (IRA / 401k)",
    description:
      "Streamlined 3-fund fixed-income sleeve balancing broad U.S. aggregate stability, TIPS inflation protection, and ultra-low-volatility floating-rate AAA CLOs.",
    allocations: [
      { symbol: "BND", weightPct: 60, roleNote: "Passive U.S. Aggregate Core (or swap for FBND)" },
      { symbol: "SCHP", weightPct: 20, roleNote: "CPI Inflation Shield" },
      { symbol: "JAAA", weightPct: 20, roleNote: "Floating-Rate Volatility Dampener" },
    ],
  },
  "balanced-income": {
    id: "balanced-income",
    title: "Balanced Income & Growth-Buffer",
    accountBadge: "Tax-Advantaged Account (IRA / 401k)",
    description:
      "Barbelled 4-fund sleeve pairing pure Treasury stock-crash ballast with corporate and high-yield income plus TIPS inflation defense.",
    allocations: [
      { symbol: "VGIT", weightPct: 40, roleNote: "Stock-Crash Treasury Ballast" },
      { symbol: "VCIT", weightPct: 30, roleNote: "Investment-Grade Corporate Income" },
      { symbol: "SCHP", weightPct: 15, roleNote: "Inflation Hedge" },
      { symbol: "USHY", weightPct: 15, roleNote: "High-Yield Satellite Booster" },
    ],
  },
  "tax-aware": {
    id: "tax-aware",
    title: "Tax-Aware Split",
    accountBadge: "Taxable Brokerage Account",
    description:
      "Engineered for high-bracket taxable accounts (24%+ federal bracket), combining federally tax-free municipal bonds with state tax-exempt intermediate Treasuries.",
    allocations: [
      { symbol: "VTEB", weightPct: 70, roleNote: "Federally Tax-Free Municipal Core" },
      { symbol: "VGIT", weightPct: 30, roleNote: "State Tax-Exempt Treasury Ballast" },
    ],
  },
};

const ROLE_COLORS: Record<Exclude<RoleKey, "all">, string> = {
  core: "#173049",
  safety: "#1b7a4e",
  income: "#c45c26",
  diversifier: "#6d28d9",
};

function rolePillClass(role: Exclude<RoleKey, "all">): string {
  if (role === "core") return "bg-[#173049]/12 text-[#173049] border border-[#173049]/25";
  if (role === "safety") return "bg-[#1b7a4e]/12 text-[#1b7a4e] border border-[#1b7a4e]/25";
  if (role === "income") return "bg-[#c45c26]/12 text-[#c45c26] border border-[#c45c26]/25";
  return "bg-[#6d28d9]/12 text-[#6d28d9] border border-[#6d28d9]/25";
}

function accountPillClass(type: BondEtfItem["accountType"]): string {
  if (type === "taxable") return "bg-[#a16207]/15 text-[#a16207] border border-[#a16207]/30";
  if (type === "either") return "bg-[#1b7a4e]/12 text-[#1b7a4e] border border-[#1b7a4e]/25";
  return "bg-black/5 text-[var(--ink)] border border-[var(--line)]";
}

function DurationYieldScatterSvg({
  etfs,
  selectedSymbol,
  onSelect,
  taxBracketPct,
}: {
  etfs: BondEtfItem[];
  selectedSymbol: string | null;
  onSelect: (sym: string) => void;
  taxBracketPct: number;
}) {
  const width = 880;
  const height = 290;
  const padL = 56;
  const padR = 36;
  const padT = 26;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxDur = 7.5;
  const minY = 3.0;
  const maxY = 8.6;

  const toX = (dur: number) => padL + (dur / maxDur) * plotW;
  const toY = (yld: number) => padT + (1 - (yld - minY) / (maxY - minY)) * plotH;

  const xTicks = [0, 1, 2, 3, 4, 5, 6, 7];
  const yTicks = [3.5, 4.5, 5.5, 6.5, 7.5, 8.5];

  // Label offsets to prevent any overlapping text between nearby dots (e.g., BND/FBND/VGIT/SCHP/VTEB)
  const labelOffsets: Record<string, { dx: number; dy: number; anchor?: "start" | "end" | "middle" }> = {
    JAAA: { dx: 10, dy: 4, anchor: "start" },
    USHY: { dx: 10, dy: 4, anchor: "start" },
    VGIT: { dx: -10, dy: -6, anchor: "end" },
    VMBS: { dx: -10, dy: 4, anchor: "end" },
    BND: { dx: 10, dy: -8, anchor: "start" },
    FBND: { dx: 10, dy: 12, anchor: "start" },
    VCIT: { dx: 10, dy: 4, anchor: "start" },
    SCHP: { dx: 10, dy: 10, anchor: "start" },
    VTEB: { dx: -10, dy: 4, anchor: "end" },
    BNDX: { dx: 10, dy: 4, anchor: "start" },
  };

  const vtebTey = +(3.8 / (1 - taxBracketPct / 100)).toFixed(2);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="block h-auto w-full"
      role="img"
      aria-label="Effective Duration vs. Yield Scatter Plot for Top 10 Bond ETFs"
    >
      {/* 4 to 7 Year Sweet Spot Highlight Band */}
      <rect
        x={toX(4)}
        y={padT}
        width={toX(7) - toX(4)}
        height={plotH}
        fill="rgba(27, 122, 78, 0.08)"
        stroke="#1b7a4e"
        strokeOpacity={0.35}
        strokeDasharray="4 4"
      />
      <text
        x={(toX(4) + toX(7)) / 2}
        y={padT + 16}
        textAnchor="middle"
        fontSize={11}
        fontWeight={700}
        fill="#1b7a4e"
      >
        5–10 Yr Horizon Sweet Spot (4–7 Yr Duration)
      </text>

      {/* Horizontal Grid Lines (Yield %) */}
      {yTicks.map((y) => {
        const py = toY(y);
        return (
          <g key={y}>
            <line
              x1={padL}
              y1={py}
              x2={width - padR}
              y2={py}
              stroke="#ddd4c4"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <text
              x={padL - 8}
              y={py + 4}
              textAnchor="end"
              fontSize={10.5}
              fill="#6b6458"
            >
              {y.toFixed(1)}%
            </text>
          </g>
        );
      })}

      {/* Vertical Grid Lines (Duration yrs) */}
      {xTicks.map((x) => {
        const px = toX(x);
        return (
          <g key={x}>
            <line
              x1={px}
              y1={padT}
              x2={px}
              y2={height - padB}
              stroke="#e6dfd0"
              strokeWidth={1}
            />
            <text
              x={px}
              y={height - padB + 16}
              textAnchor="middle"
              fontSize={10.5}
              fill="#6b6458"
            >
              {x} yr{x === 1 ? "" : "s"}
            </text>
          </g>
        );
      })}

      {/* Axes Labels */}
      <text
        x={padL + plotW / 2}
        y={height - 6}
        textAnchor="middle"
        fontSize={11}
        fontWeight={700}
        fill="#1c1915"
      >
        Effective Duration (Interest-Rate Sensitivity)
      </text>
      <text
        x={14}
        y={padT + plotH / 2}
        textAnchor="middle"
        fontSize={11}
        fontWeight={700}
        fill="#1c1915"
        transform={`rotate(-90 14 ${padT + plotH / 2})`}
      >
        Recent Yield (%)
      </text>

      {/* Dashed connector showing VTEB Tax-Equivalent Yield lift */}
      {taxBracketPct > 0 && (
        <g>
          <line
            x1={toX(6.0)}
            y1={toY(3.8)}
            x2={toX(6.0)}
            y2={toY(Math.min(maxY - 0.1, vtebTey))}
            stroke="#6d28d9"
            strokeWidth={1.4}
            strokeDasharray="3 3"
          />
          <circle
            cx={toX(6.0)}
            cy={toY(Math.min(maxY - 0.1, vtebTey))}
            r={4.5}
            fill="#fffcf7"
            stroke="#6d28d9"
            strokeWidth={1.8}
          />
          <text
            x={toX(6.0) + 9}
            y={toY(Math.min(maxY - 0.1, vtebTey)) + 4}
            fontSize={10}
            fontWeight={700}
            fill="#6d28d9"
          >
            VTEB TEY ({taxBracketPct}%): {vtebTey.toFixed(2)}%
          </text>
        </g>
      )}

      {/* ETF Points */}
      {etfs.map((item) => {
        const cx = toX(item.durationYrs);
        const cy = toY(item.yieldPct);
        const color = ROLE_COLORS[item.role];
        const active = selectedSymbol === item.symbol;
        const off = labelOffsets[item.symbol] ?? { dx: 10, dy: 4, anchor: "start" };

        return (
          <g
            key={item.symbol}
            className="cursor-pointer"
            onClick={() => onSelect(item.symbol)}
          >
            {active && (
              <circle
                cx={cx}
                cy={cy}
                r={11}
                fill={color}
                fillOpacity={0.18}
                stroke={color}
                strokeWidth={1.5}
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={active ? 6.5 : 5.5}
              fill={color}
              stroke="#fffcf7"
              strokeWidth={1.8}
            />
            <text
              x={cx + off.dx}
              y={cy + off.dy}
              textAnchor={off.anchor ?? "start"}
              fontSize={11}
              fontWeight={700}
              fill={active ? color : "#1c1915"}
            >
              {item.symbol} ({item.yieldPct.toFixed(2)}%)
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function BondEtfPage() {
  const [roleFilter, setRoleFilter] = useState<RoleKey>("all");
  const [accountFilter, setAccountFilter] = useState<AccountFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);

  // Portfolio Sleeve & Tax-Equivalent Yield Planner State
  const [modelKey, setModelKey] = useState<ModelPortfolioKey>("simple-core");
  const [bondSleeveDollars, setBondSleeveDollars] = useState("50000");
  const [taxBracket, setTaxBracket] = useState("24");
  const [coreChoice, setCoreChoice] = useState<"BND" | "FBND">("BND");

  // Live Yahoo Quote State
  const [liveEtfs, setLiveEtfs] = useState<Record<string, BondLiveQuote>>({});
  const [treasuries, setTreasuries] = useState<TreasuryRate[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadLiveMarket = useCallback(async (force = false) => {
    setRefreshing(true);
    try {
      const payload = await fetchJson<{
        etfs: Record<string, BondLiveQuote>;
        treasuries: TreasuryRate[];
        updatedAt: string;
      }>(force ? "/api/bond-etf?refresh=1" : "/api/bond-etf");
      if (payload.etfs) setLiveEtfs(payload.etfs);
      if (payload.treasuries) setTreasuries(payload.treasuries);
      if (payload.updatedAt) setUpdatedAt(payload.updatedAt);
    } catch {
      // Keep static fundamentals if live quote fetch fails
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveMarket();
  }, [loadLiveMarket]);

  const taxBracketNum = Number.parseFloat(taxBracket) || 24;
  const vtebTey = +(3.8 / (1 - taxBracketNum / 100)).toFixed(2);

  const enrichedEtfs = useMemo(() => {
    return BOND_ETFS.map((item) => {
      const live = liveEtfs[item.symbol];
      const effectiveYield = item.isTaxExemptFederal
        ? +(item.yieldPct / (1 - taxBracketNum / 100)).toFixed(2)
        : item.yieldPct;
      return {
        ...item,
        price: live?.price ?? null,
        changePercent: live?.changePercent ?? null,
        sparkline: live?.sparkline ?? [],
        sparklineChange: live?.sparklineChange ?? null,
        effectiveYield,
      };
    });
  }, [liveEtfs, taxBracketNum]);

  const filteredEtfs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedEtfs.filter((item) => {
      if (roleFilter !== "all" && item.role !== roleFilter) return false;
      if (accountFilter === "tax-advantaged" && item.accountType === "taxable") return false;
      if (accountFilter === "taxable" && item.accountType === "tax-advantaged") return false;
      if (q) {
        const hay = `${item.symbol} ${item.name} ${item.category} ${item.roleLabel} ${item.bestAccount} ${item.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedEtfs, roleFilter, accountFilter, search]);

  const sort = useTableSort(filteredEtfs, "rank", "asc");

  // Compute Model Portfolio Sleeve metrics
  const etfBySymbol = useMemo(() => {
    const map = new Map<string, (typeof enrichedEtfs)[number]>();
    for (const e of enrichedEtfs) map.set(e.symbol, e);
    return map;
  }, [enrichedEtfs]);

  const activeModel = MODEL_PORTFOLIOS[modelKey];
  const sleeveTotal = Math.max(0, Number.parseFloat(bondSleeveDollars) || 0);

  const sleeveSummary = useMemo(() => {
    const rows = activeModel.allocations.map((alloc) => {
      const sym =
        modelKey === "simple-core" && alloc.symbol === "BND" ? coreChoice : alloc.symbol;
      const etf = etfBySymbol.get(sym)!;
      const dollars = (sleeveTotal * alloc.weightPct) / 100;
      const annualIncome = (dollars * etf.yieldPct) / 100;
      const afterTaxYield = etf.isTaxExemptFederal
        ? etf.yieldPct
        : etf.yieldPct * (1 - taxBracketNum / 100);
      return {
        ...alloc,
        symbol: sym,
        etf,
        dollars,
        annualIncome,
        afterTaxYield,
      };
    });

    const weightedYield = rows.reduce(
      (sum, r) => sum + (r.weightPct / 100) * r.etf.yieldPct,
      0,
    );
    const weightedAfterTaxYield = rows.reduce(
      (sum, r) => sum + (r.weightPct / 100) * r.afterTaxYield,
      0,
    );
    const weightedDuration = rows.reduce(
      (sum, r) => sum + (r.weightPct / 100) * r.etf.durationYrs,
      0,
    );
    const weightedEr = rows.reduce(
      (sum, r) => sum + (r.weightPct / 100) * r.etf.expenseRatio,
      0,
    );
    const totalAnnualIncome = rows.reduce((sum, r) => sum + r.annualIncome, 0);

    return {
      rows,
      weightedYield,
      weightedAfterTaxYield,
      weightedDuration,
      weightedEr,
      totalAnnualIncome,
    };
  }, [activeModel, modelKey, coreChoice, etfBySymbol, sleeveTotal, taxBracketNum]);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      {/* Page Header */}
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="rounded border border-[var(--line)] bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-[var(--accent)] uppercase">
              Fixed Income Playbook · 5–10 Year Horizon
            </span>
            <button
              type="button"
              onClick={() => loadLiveMarket(true)}
              disabled={refreshing}
              className="btn-ghost py-0.5 px-2.5 text-[11px]"
            >
              {refreshing ? "Refreshing Quotes…" : "Refresh Live Quotes"}
            </button>
            {updatedAt && (
              <span className="text-[11px] muted">
                Quotes: {formatDateTime(updatedAt)}
              </span>
            )}
          </div>
          <h1 className="serif text-3xl">Bond ETFs for a 5–10 Year Horizon</h1>
          <p className="mt-1 max-w-4xl text-sm muted">
            For a <strong className="text-[var(--ink)]">5- to 10-year investment horizon</strong>,
            the sweet spot in fixed income is{" "}
            <strong className="text-[var(--ink)]">
              intermediate-term duration (roughly 4 to 7 years)
            </strong>
            . Matching bond duration to your time horizon locks in attractive yields while limiting
            the severe price swings of long-term bonds (15+ years) and avoiding reinvestment risk if
            interest rates decline.
          </p>
        </div>
      </div>

      {/* Live U.S. Treasury Yield Curve Strip + Horizon KPIs */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {treasuries.length > 0 ? (
          treasuries.map((t) => (
            <div key={t.symbol} className="panel border-l-4 border-l-[var(--navy)] p-3.5">
              <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                {t.label} ({t.symbol})
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-[var(--ink)]">
                  {t.yieldPct != null ? `${formatNumber(t.yieldPct)}%` : "—"}
                </span>
                {t.changePercent != null && (
                  <span className={`text-xs font-semibold ${signedClass(t.changePercent)}`}>
                    {formatPercent(t.changePercent)}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] muted">Live U.S. Treasury benchmark rate</div>
            </div>
          ))
        ) : (
          <>
            <div className="panel border-l-4 border-l-[var(--navy)] p-3.5">
              <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                Target Duration Sweet Spot
              </div>
              <div className="mt-1 text-xl font-extrabold text-[var(--navy)]">4 – 7 Years</div>
              <div className="mt-0.5 text-[11px] muted">Matches 5–10 year horizon</div>
            </div>
            <div className="panel border-l-4 border-l-[var(--up)] p-3.5">
              <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                Core Inv.-Grade Yields
              </div>
              <div className="mt-1 text-xl font-extrabold text-[var(--up)]">~4.9% – 5.9%</div>
              <div className="mt-0.5 text-[11px] muted">VGIT / BND / VCIT range</div>
            </div>
            <div className="panel border-l-4 border-l-[var(--accent)] p-3.5">
              <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                Ultra-Low Cost Passive Core
              </div>
              <div className="mt-1 text-xl font-extrabold text-[var(--ink)]">0.03% ER</div>
              <div className="mt-0.5 text-[11px] muted">BND, VGIT, VCIT, SCHP, VMBS, VTEB</div>
            </div>
            <div className="panel border-l-4 border-l-[#6d28d9] p-3.5">
              <div className="text-[11px] font-semibold tracking-wider uppercase muted">
                VTEB Tax-Equivalent Yield ({taxBracketNum}%)
              </div>
              <div className="mt-1 text-xl font-extrabold text-[#6d28d9]">
                ~{formatNumber(vtebTey)}%
              </div>
              <div className="mt-0.5 text-[11px] muted">From ~3.80% tax-free muni yield</div>
            </div>
          </>
        )}
      </div>

      {/* Top 10 Bond ETFs Interactive Comparison Table */}
      <div className="panel mb-6">
        <div className="border-b border-[var(--line)] p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="serif text-xl">Top 10 Bond ETFs for a 5–10 Year Horizon</h2>
              <p className="mt-0.5 text-xs muted">
                Liquid, well-established ETFs covering core stability, inflation protection, tax
                efficiency, and income generation. Click any ticker to open its full Alpha Desk
                research sheet.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="select w-auto text-xs"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value as AccountFilter)}
                aria-label="Filter by best account type"
              >
                <option value="all">All Account Types</option>
                <option value="tax-advantaged">IRA / 401(k) Friendly</option>
                <option value="taxable">Taxable Brokerage Friendly</option>
              </select>
              <div className="w-full sm:w-52">
                <input
                  type="text"
                  className="input text-xs"
                  placeholder="Search ticker or role…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Role Filter Pills */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All 10 ETFs" },
                { id: "core", label: "Core Foundations" },
                { id: "safety", label: "Safety & Inflation" },
                { id: "income", label: "Income Boosters" },
                { id: "diversifier", label: "Diversifiers & Tax-Free" },
              ] as Array<{ id: RoleKey; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={roleFilter === tab.id ? "btn text-xs font-semibold" : "btn-ghost text-xs"}
                onClick={() => setRoleFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table-grid">
            <thead>
              <tr>
                <SortTh label="#" column="rank" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Ticker" column="symbol" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Category / Role" column="category" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Trend" column="sparklineChange" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Live Price" column="price" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Expense Ratio" column="expenseRatio" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Eff. Duration" column="durationYrs" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Recent Yield*" column="yieldPct" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
                <SortTh label="Best Account Type" column="bestAccount" sortKey={sort.sortKey} sortDir={sort.sortDir} onSort={sort.toggle} />
              </tr>
            </thead>
            <tbody>
              {sort.rows.map((row) => (
                <tr
                  key={row.symbol}
                  onClick={() => setSelectedSymbol(row.symbol)}
                  className={
                    selectedSymbol === row.symbol
                      ? "cursor-pointer bg-[#f3ebe0]"
                      : "cursor-pointer"
                  }
                >
                  <td className="font-semibold muted">{row.rank}</td>
                  <td className="whitespace-nowrap">
                    <Link
                      href={`/stock/${row.symbol}`}
                      className="ticker text-[var(--navy)]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {row.symbol}
                    </Link>
                    <div className="max-w-[240px] truncate text-xs muted" title={row.name}>
                      {row.name}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="text-xs font-semibold text-[var(--ink)]">{row.category}</div>
                    <span
                      className={`mt-0.5 inline-block rounded-full px-2 py-0.2 text-[10px] font-bold ${rolePillClass(
                        row.role,
                      )}`}
                    >
                      {row.roleLabel}
                    </span>
                  </td>
                  <td className="spark-cell">
                    <Sparkline values={row.sparkline} />
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="font-semibold text-[var(--ink)]">{formatPrice(row.price)}</div>
                    {row.changePercent != null && (
                      <div className={`text-[11px] ${signedClass(row.changePercent)}`}>
                        {formatPercent(row.changePercent)}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap font-medium text-[var(--ink)]">
                    {row.expenseRatio.toFixed(2)}%
                  </td>
                  <td className="whitespace-nowrap">
                    <span className="font-medium text-[var(--ink)]">{row.durationDisplay}</span>
                    {row.durationYrs >= 4 && row.durationYrs <= 7 && (
                      <div className="text-[10px] font-semibold text-[var(--up)]">Sweet Spot</div>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="font-bold text-[var(--up)]">{row.yieldDisplay}</div>
                    {row.isTaxExemptFederal && (
                      <div className="text-[10px] font-semibold text-[#6d28d9]">
                        TEY ({taxBracketNum}%): ~{formatNumber(vtebTey)}%
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${accountPillClass(
                        row.accountType,
                      )}`}
                    >
                      {row.bestAccount}
                    </span>
                  </td>
                </tr>
              ))}
              {!sort.rows.length && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-sm muted">
                    No Bond ETFs match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-[var(--line)] bg-[#f9f6ef] px-5 py-2.5 text-[11px] muted">
          * Yields reflect recent 30-day SEC yields (or trailing 12-month distribution yield for{" "}
          <strong>SCHP</strong>, whose SEC yield swings sharply with monthly CPI prints) as of late
          2026. Bond yields fluctuate daily with market rates.
        </div>
      </div>

      {/* Duration vs. Yield Visual Map */}
      <div className="panel mb-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="serif text-xl">Duration vs. Yield Map (5–10 Year Sweet Spot)</h2>
            <p className="mt-0.5 text-xs muted">
              Compare interest-rate sensitivity against income across all 10 ETFs. Includes live
              Tax-Equivalent Yield (TEY) adjustment for <strong>VTEB</strong> at your selected federal
              tax bracket ({taxBracketNum}%).
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#173049]" />
              Core
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1b7a4e]" />
              Safety &amp; Inflation
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#c45c26]" />
              Income
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#6d28d9]" />
              Diversifiers
            </span>
          </div>
        </div>
        <div className="rounded border border-[var(--line)] bg-[#f9f6ef] p-3">
          <DurationYieldScatterSvg
            etfs={BOND_ETFS}
            selectedSymbol={selectedSymbol}
            onSelect={(sym) => setSelectedSymbol(sym === selectedSymbol ? null : sym)}
            taxBracketPct={taxBracketNum}
          />
        </div>
      </div>

      {/* Practical Ways to Combine Them — Interactive Model Sleeve & Tax-Equivalent Yield Calculator */}
      <div className="panel mb-6 p-5">
        <div className="mb-4">
          <h2 className="serif text-xl">Practical Ways to Combine Them (Model Bond Sleeves)</h2>
          <p className="mt-0.5 text-xs muted">
            You do not need to own all 10—most investors are better served by picking{" "}
            <strong className="text-[var(--ink)]">2 to 4 complementary funds</strong>. Choose a
            model sleeve and enter your bond allocation &amp; federal tax bracket to estimate
            blended yield, duration, fees, and annual income.
          </p>
        </div>

        {/* Model Selector Buttons */}
        <div className="mb-4 flex flex-wrap gap-2">
          {(Object.keys(MODEL_PORTFOLIOS) as ModelPortfolioKey[]).map((key) => {
            const m = MODEL_PORTFOLIOS[key];
            const active = modelKey === key;
            return (
              <button
                key={key}
                type="button"
                className={active ? "btn text-xs font-semibold" : "btn-ghost text-xs"}
                onClick={() => setModelKey(key)}
              >
                {m.title}
              </button>
            );
          })}
        </div>

        {/* Inputs Row */}
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold muted">
              Bond Sleeve Allocation ($)
            </label>
            <input
              type="number"
              className="input text-sm"
              value={bondSleeveDollars}
              step="5000"
              onChange={(e) => setBondSleeveDollars(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold muted">
              Federal Tax Bracket (for VTEB TEY &amp; After-Tax Yield)
            </label>
            <select
              className="select text-sm"
              value={taxBracket}
              onChange={(e) => setTaxBracket(e.target.value)}
            >
              <option value="12">12% Federal Bracket</option>
              <option value="22">22% Federal Bracket</option>
              <option value="24">24% Federal Bracket (Muni Breakeven Zone)</option>
              <option value="32">32% Federal Bracket</option>
              <option value="35">35% Federal Bracket</option>
              <option value="37">37% Federal Bracket</option>
            </select>
          </div>
          {modelKey === "simple-core" ? (
            <div>
              <label className="mb-1 block text-xs font-semibold muted">
                60% Core Anchor Choice
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={coreChoice === "BND" ? "btn flex-1 text-xs" : "btn-ghost flex-1 text-xs"}
                  onClick={() => setCoreChoice("BND")}
                >
                  BND (Passive 0.03%)
                </button>
                <button
                  type="button"
                  className={coreChoice === "FBND" ? "btn flex-1 text-xs" : "btn-ghost flex-1 text-xs"}
                  onClick={() => setCoreChoice("FBND")}
                >
                  FBND (Active 0.36%)
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded border border-[var(--line)] bg-[#f9f6ef] px-3.5 py-2">
              <div className="text-[11px] font-semibold uppercase muted">Recommended Account</div>
              <div className="mt-0.5 text-xs font-bold text-[var(--navy)]">
                {activeModel.accountBadge}
              </div>
            </div>
          )}
        </div>

        {/* Active Model Description + KPI Strip */}
        <div className="rounded border border-[var(--line)] bg-[#f9f6ef] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-sm font-bold text-[var(--ink)]">{activeModel.title}</span>
              <span className="ml-2 rounded border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-[11px] font-semibold text-[var(--navy)]">
                {activeModel.accountBadge}
              </span>
              <p className="mt-1 text-xs muted">{activeModel.description}</p>
            </div>
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-l-4 border-[var(--up)] bg-[var(--card)] p-3">
              <div className="text-[10px] font-semibold uppercase muted">Blended Pre-Tax Yield</div>
              <div className="mt-0.5 text-xl font-extrabold text-[var(--up)]">
                {formatNumber(sleeveSummary.weightedYield)}%
              </div>
              <div className="text-[11px] muted">
                ~${formatNumber(sleeveSummary.totalAnnualIncome, 0)} / yr est. income
              </div>
            </div>
            <div className="border-l-4 border-[#6d28d9] bg-[var(--card)] p-3">
              <div className="text-[10px] font-semibold uppercase muted">
                Est. After-Tax Yield ({taxBracketNum}% Fed)
              </div>
              <div className="mt-0.5 text-xl font-extrabold text-[#6d28d9]">
                {formatNumber(sleeveSummary.weightedAfterTaxYield)}%
              </div>
              <div className="text-[11px] muted">
                {modelKey === "tax-aware"
                  ? "VTEB federally tax-free + VGIT state-exempt"
                  : "Hold in IRA/401(k) to keep full pre-tax yield"}
              </div>
            </div>
            <div className="border-l-4 border-[var(--navy)] bg-[var(--card)] p-3">
              <div className="text-[10px] font-semibold uppercase muted">Weighted Duration</div>
              <div className="mt-0.5 text-xl font-extrabold text-[var(--navy)]">
                {formatNumber(sleeveSummary.weightedDuration, 1)} yrs
              </div>
              <div className="text-[11px] muted">Within 4–7 yr sweet spot</div>
            </div>
            <div className="border-l-4 border-[var(--accent)] bg-[var(--card)] p-3">
              <div className="text-[10px] font-semibold uppercase muted">Weighted Expense Ratio</div>
              <div className="mt-0.5 text-xl font-extrabold text-[var(--ink)]">
                {formatNumber(sleeveSummary.weightedEr, 2)}%
              </div>
              <div className="text-[11px] muted">
                ~${formatNumber((sleeveTotal * sleeveSummary.weightedEr) / 100, 0)} / yr in fund fees
              </div>
            </div>
          </div>

          {/* Allocation Breakdown Table */}
          <div className="overflow-x-auto rounded border border-[var(--line)] bg-[var(--card)]">
            <table className="table-grid">
              <thead>
                <tr>
                  <th>ETF</th>
                  <th>Weight</th>
                  <th>Role in Sleeve</th>
                  <th>Allocation ($)</th>
                  <th>Est. Annual Income</th>
                  <th>Duration</th>
                  <th>Yield</th>
                </tr>
              </thead>
              <tbody>
                {sleeveSummary.rows.map((r) => (
                  <tr key={r.symbol}>
                    <td className="whitespace-nowrap">
                      <Link href={`/stock/${r.symbol}`} className="ticker text-[var(--navy)]">
                        {r.symbol}
                      </Link>
                      <div className="text-[11px] muted">{r.etf.name}</div>
                    </td>
                    <td className="font-bold text-[var(--ink)]">{r.weightPct}%</td>
                    <td className="text-xs muted">{r.roleNote}</td>
                    <td className="font-semibold text-[var(--ink)]">
                      ${formatNumber(r.dollars, 0)}
                    </td>
                    <td className="font-semibold text-[var(--up)]">
                      ${formatNumber(r.annualIncome, 0)} / yr
                    </td>
                    <td className="text-xs">{r.etf.durationDisplay}</td>
                    <td className="font-semibold text-[var(--up)]">{r.etf.yieldDisplay}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Breakdown by Portfolio Role */}
      <div className="mb-6">
        <h2 className="serif mb-3 text-xl">Breakdown by Portfolio Role</h2>
        <div className="flex flex-col gap-4">
          {ROLE_SECTIONS.map((sec) => {
            const items = BOND_ETFS.filter((e) => e.role === sec.id);
            return (
              <div key={sec.id} className="panel p-5">
                <div className="mb-3 flex items-center gap-2.5">
                  <span
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: sec.accentColor }}
                  >
                    {sec.step}
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[var(--ink)]">{sec.title}</h3>
                    <p className="text-xs muted">{sec.subtitle}</p>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => (
                    <div
                      key={item.symbol}
                      className="flex flex-col justify-between rounded border border-[var(--line)] bg-[#f9f6ef] p-4"
                      style={{ borderLeftWidth: "4px", borderLeftColor: sec.accentColor }}
                    >
                      <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <Link
                            href={`/stock/${item.symbol}`}
                            className="ticker text-base text-[var(--navy)]"
                          >
                            {item.symbol}
                          </Link>
                          <span className="text-xs font-bold text-[var(--up)]">
                            {item.yieldDisplay}
                          </span>
                        </div>
                        <div className="mb-2 text-xs font-semibold text-[var(--ink)]">
                          {item.name}
                        </div>
                        <p className="text-xs leading-relaxed muted">{item.summary}</p>
                        {item.keyNote && (
                          <p className="mt-2 rounded border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink)]">
                            <strong>Note:</strong> {item.keyNote}
                          </p>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5 text-[11px] muted">
                        <span>
                          ER <strong className="text-[var(--ink)]">{item.expenseRatio.toFixed(2)}%</strong>{" "}
                          · Dur <strong className="text-[var(--ink)]">{item.durationDisplay}</strong>
                        </span>
                        <span className="font-semibold text-[var(--navy)]">{item.bestAccount}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-xs muted">
        Informational fixed-income framework only; yields, effective durations, and tax treatment
        depend on market conditions and personal tax status. Verify current 30-day SEC yields and
        fund prospectuses before investing.
      </p>
    </div>
  );
}
