import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Radio,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Holding, PortfolioSummary, QuantOverview } from '../types';
import { formatINR, formatPct, formatSignedINR, pnlColor, triageBadgeClass } from '../utils';
import { GraphCoach } from './GraphCoach';

interface Props {
  summary: PortfolioSummary;
  holdings: Holding[];
  quant: QuantOverview | null;
  autoLive: boolean;
  countdown: number;
  refreshing: boolean;
  onToggleAutoLive: () => void;
  onRefreshLive: () => void;
  onInspectStock: (symbol: string) => void;
  onOpenUpload: () => void;
  onOpenLesson: (lessonId: string) => void;
  onOpenTriage: () => void;
}

const SECTOR_COLORS = [
  '#10b981',
  '#38bdf8',
  '#a78bfa',
  '#f59e0b',
  '#fb7185',
  '#2dd4bf',
  '#818cf8',
  '#f97316',
  '#94a3b8',
];

type StatusFilter = 'ALL' | 'GAINERS' | 'LOSERS' | 'CRITICAL';
type SortKey = 'current_value' | 'net_pnl' | 'net_chg_pct' | 'day_chg_pct' | 'weight_pct' | 'symbol';

export function LivePortfolioTab({
  summary,
  holdings,
  quant,
  autoLive,
  countdown,
  refreshing,
  onToggleAutoLive,
  onRefreshLive,
  onInspectStock,
  onOpenUpload,
  onOpenLesson,
  onOpenTriage,
}: Props) {
  const { kpis, sectors, benchmark } = summary;
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('current_value');
  const [sortAsc, setSortAsc] = useState(false);
  const [showSectorChart, setShowSectorChart] = useState(false);

  const sectorNames = useMemo(
    () => Array.from(new Set(holdings.map((h) => h.sector))).sort(),
    [holdings]
  );

  const dayGainers = useMemo(
    () => [...holdings].sort((a, b) => b.day_chg_pct - a.day_chg_pct).slice(0, 3),
    [holdings]
  );
  const dayLosers = useMemo(
    () => [...holdings].sort((a, b) => a.day_chg_pct - b.day_chg_pct).slice(0, 3),
    [holdings]
  );

  const criticalCount = useMemo(
    () =>
      holdings.filter(
        (h) => h.triage_status === 'Critical Laggard' || h.triage_status === 'Review / Laggard'
      ).length,
    [holdings]
  );

  const filteredHoldings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return holdings
      .filter((h) => {
        if (sectorFilter !== 'ALL' && h.sector !== sectorFilter) return false;
        if (statusFilter === 'GAINERS' && h.net_pnl <= 0) return false;
        if (statusFilter === 'LOSERS' && h.net_pnl >= 0) return false;
        if (
          statusFilter === 'CRITICAL' &&
          h.triage_status !== 'Critical Laggard' &&
          h.triage_status !== 'Review / Laggard'
        ) {
          return false;
        }
        if (
          q &&
          !h.symbol.toLowerCase().includes(q) &&
          !h.company_name.toLowerCase().includes(q) &&
          !h.sector.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = a[sortKey] ?? 0;
        const bv = b[sortKey] ?? 0;
        if (typeof av === 'string' && typeof bv === 'string') {
          return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        }
        return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
      });
  }, [holdings, search, sectorFilter, statusFilter, sortKey, sortAsc]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortAsc(!sortAsc);
    else {
      setSortKey(k);
      setSortAsc(false);
    }
  };

  if (holdings.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/15 bg-[#111114] p-10 text-center">
        <h2 className="text-lg font-semibold text-white">No Holdings Loaded Yet</h2>
        <p className="mx-auto mt-2 max-w-md text-xs text-zinc-400">
          Import your holdings CSV/Excel from Zerodha, Groww, Upstox, Angel One, or IIFL — or load the ₹5L Starter Portfolio to see live NSE valuations.
        </p>
        <button
          type="button"
          onClick={onOpenUpload}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
        >
          <Upload className="h-4 w-4" />
          <span>Import Broker CSV / Load Starter</span>
        </button>
      </div>
    );
  }

  const winRatio = kpis.holdings_count ? (kpis.winners_count / kpis.holdings_count) * 100 : 50;

  return (
    <div className="space-y-6">
      {/* HERO LIVE VALUATION CARD */}
      <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#131318] via-[#111114] to-[#0d1412] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              LIVE NSE FEED
            </span>
            <span className="text-xs text-zinc-400">
              {kpis.holdings_count} active positions
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAutoLive}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                autoLive
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{autoLive ? `Auto 60s (${countdown}s)` : 'Auto Off'}</span>
            </button>

            <button
              type="button"
              onClick={onRefreshLive}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh Live'}</span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Live Portfolio Value
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <span className="font-mono-num text-4xl font-bold tracking-tight text-white sm:text-5xl">
                  {formatINR(kpis.total_current_value)}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono-num text-xs font-semibold ${
                    kpis.day_pnl >= 0
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {kpis.day_pnl >= 0 ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  )}
                  {formatSignedINR(kpis.day_pnl)} ({formatPct(kpis.day_pnl_pct)}) today
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-4">
              <div>
                <div className="text-[11px] text-zinc-500">Invested Capital</div>
                <div className="mt-0.5 font-mono-num text-sm font-semibold text-zinc-100">
                  {formatINR(kpis.total_invested)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Live Unrealized P&amp;L</div>
                <div className={`mt-0.5 font-mono-num text-sm font-semibold ${pnlColor(kpis.unrealized_pnl)}`}>
                  {formatSignedINR(kpis.unrealized_pnl)} ({formatPct(kpis.unrealized_pnl_pct)})
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Realized (Closed)</div>
                <div className={`mt-0.5 font-mono-num text-sm font-semibold ${pnlColor(kpis.realized_pnl)}`}>
                  {formatSignedINR(kpis.realized_pnl)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">All-Time Net P&amp;L</div>
                <div className={`mt-0.5 font-mono-num text-sm font-semibold ${pnlColor(kpis.combined_all_time_pnl)}`}>
                  {formatSignedINR(kpis.combined_all_time_pnl)}
                </div>
              </div>
            </div>
          </div>

          {/* 1Y Portfolio vs NIFTY Mini Curve */}
          <div className="rounded-xl border border-white/[0.06] bg-zinc-950/60 p-3.5 lg:col-span-5">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-300">1Y Curve vs NIFTY 50 (Base 100)</span>
              {benchmark && (
                <span className={`font-mono-num font-semibold ${pnlColor(benchmark.day_change_pct)}`}>
                  NIFTY {benchmark.ltp.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (
                  {formatPct(benchmark.day_change_pct)})
                </span>
              )}
            </div>
            {quant && !quant.empty && quant.equity_curve.length > 0 ? (
              <div className="h-32 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={quant.equity_curve}>
                    <XAxis dataKey="date" hide />
                    <YAxis domain={['auto', 'auto']} hide />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '0.65rem',
                        fontSize: '11px',
                      }}
                    />
                    <Line type="monotone" dataKey="portfolio" name="Portfolio" stroke="#10b981" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="nifty50" name="NIFTY 50" stroke="#71717a" strokeWidth={1.5} strokeDasharray="3 3" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center text-xs text-zinc-500">
                1Y backtest curve loading...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* COMPACT INSIGHT STRIP (3 CARDS) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1: Today's Top Movers */}
        <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200">Today&apos;s Live Movers</span>
            <span className="text-[11px] text-zinc-500">Click stock to inspect</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="min-w-0 space-y-1.5">
              {dayGainers.map((h) => (
                <button
                  key={h.instrument}
                  type="button"
                  onClick={() => onInspectStock(h.symbol)}
                  className="flex w-full items-center justify-between gap-1.5 rounded-lg bg-emerald-500/[0.07] px-2 py-1.5 text-left hover:bg-emerald-500/15"
                >
                  <span className="flex min-w-0 items-center gap-1 font-semibold text-zinc-100">
                    <TrendingUp className="h-3 w-3 shrink-0 text-emerald-400" />
                    <span className="truncate">{h.symbol}</span>
                  </span>
                  <span className="shrink-0 font-mono-num text-[11px] font-semibold text-emerald-400">
                    {formatPct(h.day_chg_pct)}
                  </span>
                </button>
              ))}
            </div>
            <div className="min-w-0 space-y-1.5">
              {dayLosers.map((h) => (
                <button
                  key={h.instrument}
                  type="button"
                  onClick={() => onInspectStock(h.symbol)}
                  className="flex w-full items-center justify-between gap-1.5 rounded-lg bg-rose-500/[0.07] px-2 py-1.5 text-left hover:bg-rose-500/15"
                >
                  <span className="flex min-w-0 items-center gap-1 font-semibold text-zinc-100">
                    <TrendingDown className="h-3 w-3 shrink-0 text-rose-400" />
                    <span className="truncate">{h.symbol}</span>
                  </span>
                  <span className="shrink-0 font-mono-num text-[11px] font-semibold text-rose-400">
                    {formatPct(h.day_chg_pct)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Card 2: Portfolio Breadth & Triage */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Winners vs. Losers Breadth</span>
              <span className="font-mono-num text-xs text-zinc-400">
                {kpis.winners_count}W / {kpis.losers_count}L
              </span>
            </div>
            <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-rose-500/50">
              <div className="h-full bg-emerald-400" style={{ width: `${winRatio}%` }} />
            </div>
            <p className="mt-3 text-xs text-zinc-400">
              {criticalCount > 0
                ? `${criticalCount} holding(s) flagged for review (down ≥10% or deep off 52W high).`
                : 'All holdings are within healthy risk thresholds.'}
            </p>
          </div>
          {criticalCount > 0 && (
            <button
              type="button"
              onClick={onOpenTriage}
              className="mt-3 inline-flex w-fit items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200"
            >
              <span>Inspect Laggards in Analytics Lab &rarr;</span>
            </button>
          )}
        </div>

        {/* Card 3: Top Sectors */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Top Sector Exposure</span>
              <button
                type="button"
                onClick={() => setShowSectorChart(!showSectorChart)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
              >
                <BarChart3 className="h-3 w-3" />
                <span>{showSectorChart ? 'Hide Chart' : 'Chart & AI'}</span>
                {showSectorChart ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            </div>
            <div className="space-y-2">
              {sectors.slice(0, 4).map((s, idx) => (
                <div key={s.sector} className="text-xs">
                  <div className="flex justify-between">
                    <span className="truncate text-zinc-300">{s.sector}</span>
                    <span className="font-mono-num text-zinc-400">
                      {s.weight_pct.toFixed(1)}% ·{' '}
                      <span className={pnlColor(s.net_chg_pct)}>{formatPct(s.net_chg_pct)}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, s.weight_pct)}%`,
                        backgroundColor: SECTOR_COLORS[idx % SECTOR_COLORS.length],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Sector Allocation Chart + AI GraphCoach */}
      {showSectorChart && (
        <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Sector Allocation &amp; Performance</h3>
              <p className="text-xs text-zinc-400">Current market value across {sectors.length} sectors</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sectors} layout="vertical" margin={{ top: 4, right: 24, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} stroke="#71717a" fontSize={11} />
                <YAxis type="category" dataKey="sector" width={140} stroke="#a1a1aa" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18181b',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown) => [formatINR(Number(v)), 'Live Value']}
                />
                <Bar dataKey="current_value" radius={[0, 4, 4, 0]}>
                  {sectors.map((entry, idx) => (
                    <Cell key={entry.sector} fill={SECTOR_COLORS[idx % SECTOR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <GraphCoach chartId="sector_allocation" onOpenLesson={onOpenLesson} />
        </div>
      )}

      {/* CLEAN HOLDINGS TABLE */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter ticker or company..."
                className="w-full rounded-xl border border-white/10 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="ALL">All Sectors</option>
              {sectorNames.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'ALL', label: `All (${holdings.length})` },
                { id: 'GAINERS', label: `Gainers (${kpis.winners_count})` },
                { id: 'LOSERS', label: `Losers (${kpis.losers_count})` },
                { id: 'CRITICAL', label: `Needs Review (${criticalCount})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  statusFilter === pill.id
                    ? 'bg-white text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] text-zinc-500">
                <th className="px-5 py-3 font-medium">
                  <button type="button" onClick={() => toggleSort('symbol')} className="inline-flex items-center gap-1 hover:text-white">
                    Stock <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right font-medium">Qty · Avg</th>
                <th className="px-3 py-3 text-right font-medium">
                  <button type="button" onClick={() => toggleSort('day_chg_pct')} className="inline-flex items-center gap-1 hover:text-white">
                    Live LTP · Day <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <button type="button" onClick={() => toggleSort('current_value')} className="inline-flex items-center gap-1 hover:text-white">
                    Live Value <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <button type="button" onClick={() => toggleSort('net_pnl')} className="inline-flex items-center gap-1 hover:text-white">
                    Net P&amp;L <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="hidden px-3 py-3 font-medium md:table-cell">52W Range</th>
                <th className="px-3 py-3 text-right font-medium">
                  <button type="button" onClick={() => toggleSort('weight_pct')} className="inline-flex items-center gap-1 hover:text-white">
                    Weight <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-medium">Signal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredHoldings.map((h) => {
                const pos52 =
                  h.week52_low !== null && h.week52_high !== null && h.week52_high > h.week52_low
                    ? Math.max(0, Math.min(100, ((h.ltp - h.week52_low) / (h.week52_high - h.week52_low)) * 100))
                    : null;

                return (
                  <tr
                    key={h.instrument}
                    onClick={() => onInspectStock(h.symbol)}
                    className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-800/90 font-mono-num text-[10px] font-bold text-zinc-200 ring-1 ring-white/[0.06]">
                          {h.symbol.slice(0, 3)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-white">{h.symbol}</div>
                          <div className="max-w-[160px] truncate text-[11px] text-zinc-500">
                            {h.sector}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="text-zinc-200">{h.qty}</div>
                      <div className="text-[11px] text-zinc-500">{formatINR(h.avg_price, 1)}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="font-medium text-white">{formatINR(h.ltp, 2)}</div>
                      <div className={`text-[11px] ${pnlColor(h.day_chg_pct)}`}>
                        {formatPct(h.day_chg_pct)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="font-medium text-white">{formatINR(h.current_value)}</div>
                      <div className="text-[11px] text-zinc-500">Cost {formatINR(h.invested_value)}</div>
                    </td>
                    <td className={`px-3 py-3 text-right font-mono-num font-semibold ${pnlColor(h.net_pnl)}`}>
                      <div>{formatSignedINR(h.net_pnl)}</div>
                      <div className="text-[11px] opacity-85">{formatPct(h.net_chg_pct)}</div>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      {pos52 !== null ? (
                        <div className="w-28">
                          <div className="relative h-1.5 rounded-full bg-zinc-800">
                            <div
                              className="h-full rounded-full bg-sky-400/70"
                              style={{ width: `${pos52}%` }}
                            />
                            <div
                              className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-zinc-950"
                              style={{ left: `${pos52}%` }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between font-mono-num text-[10px] text-zinc-500">
                            <span>{Math.round(h.week52_low!)}</span>
                            <span>{Math.round(h.week52_high!)}</span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-zinc-300">
                      {h.weight_pct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3">
                      <span
                        title={h.triage_reason}
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${triageBadgeClass(
                          h.triage_status
                        )}`}
                      >
                        {h.triage_status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
