import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, Layers, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import type { PortfolioSummary } from '../types';
import { formatINR, formatPct, formatSignedINR, pnlColor } from '../utils';
import { GraphCoach } from './GraphCoach';

interface Props {
  summary: PortfolioSummary;
  onOpenLesson?: (lessonId: string) => void;
}

const SECTOR_COLORS = [
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#fbbf24',
  '#fb7185',
  '#2dd4bf',
  '#818cf8',
  '#f97316',
  '#94a3b8',
  '#e879f9',
];

export function OverviewTab({ summary, onOpenLesson }: Props) {
  const { kpis, sectors, top_winners, top_losers, benchmark } = summary;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Invested</span>
            <Wallet className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-white">
            {formatINR(kpis.total_invested)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {kpis.holdings_count} holdings ({kpis.winners_count} up / {kpis.losers_count} down)
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Live Portfolio Value</span>
            <Layers className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-white">
            {formatINR(kpis.total_current_value)}
          </div>
          <div className={`mt-1 text-xs font-medium ${pnlColor(kpis.since_snapshot_delta)}`}>
            {formatSignedINR(kpis.since_snapshot_delta)} since Dec 7 snapshot
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Live Unrealized P&amp;L</span>
            {kpis.unrealized_pnl >= 0 ? (
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            ) : (
              <TrendingDown className="h-4 w-4 text-rose-400" />
            )}
          </div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(kpis.unrealized_pnl)}`}>
            {formatSignedINR(kpis.unrealized_pnl)}
          </div>
          <div className={`mt-1 text-xs font-medium ${pnlColor(kpis.unrealized_pnl_pct)}`}>
            {formatPct(kpis.unrealized_pnl_pct)} on cost
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Today&apos;s P&amp;L</span>
            {kpis.day_pnl >= 0 ? (
              <ArrowUpRight className="h-4 w-4 text-emerald-400" />
            ) : (
              <ArrowDownRight className="h-4 w-4 text-rose-400" />
            )}
          </div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(kpis.day_pnl)}`}>
            {formatSignedINR(kpis.day_pnl)}
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs">
            <span className={pnlColor(kpis.day_pnl_pct)}>{formatPct(kpis.day_pnl_pct)}</span>
            {benchmark && (
              <span className="text-slate-500">
                vs NIFTY {formatPct(benchmark.day_change_pct)}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-gradient-to-br from-slate-900 to-emerald-950/30 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-300/80">
            <span>All-Time Net P&amp;L</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(kpis.combined_all_time_pnl)}`}>
            {formatSignedINR(kpis.combined_all_time_pnl)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Realized {formatSignedINR(kpis.realized_pnl)} (2021–26)
          </div>
        </div>
      </div>

      {/* Sector Allocation Chart + Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Sector Allocation (Live Value)</h2>
              <p className="text-xs text-slate-400">Current market exposure across {sectors.length} sectors</p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sectors}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`}
                  stroke="#64748b"
                  fontSize={11}
                />
                <YAxis
                  type="category"
                  dataKey="sector"
                  width={135}
                  stroke="#94a3b8"
                  fontSize={11}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [formatINR(Number(value)), 'Current Value']}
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

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-5">
          <h2 className="mb-3 text-base font-semibold text-white">Sector Performance</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 font-medium">Sector</th>
                  <th className="py-2 text-right font-medium">Stocks</th>
                  <th className="py-2 text-right font-medium">Weight</th>
                  <th className="py-2 text-right font-medium">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sectors.map((s) => (
                  <tr key={s.sector} className="hover:bg-slate-800/40">
                    <td className="py-2 font-medium text-slate-200">{s.sector}</td>
                    <td className="py-2 text-right text-slate-400">{s.count}</td>
                    <td className="py-2 text-right text-slate-300">{s.weight_pct.toFixed(1)}%</td>
                    <td className={`py-2 text-right font-medium ${pnlColor(s.net_pnl)}`}>
                      <div>{formatSignedINR(s.net_pnl)}</div>
                      <div className="text-[10px] opacity-80">{formatPct(s.net_chg_pct)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Top Winners vs Top Losers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-emerald-400">Top 5 Winners</h2>
            <span className="text-xs text-slate-400">By unrealized ₹ gain</span>
          </div>
          <div className="space-y-2.5">
            {top_winners.map((h) => (
              <div
                key={h.instrument}
                className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{h.symbol}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {h.sector}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {h.qty} qty · Avg {formatINR(h.avg_price, 2)} → Live {formatINR(h.ltp, 2)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-emerald-400">{formatSignedINR(h.net_pnl)}</div>
                  <div className="text-xs text-emerald-400/80">{formatPct(h.net_chg_pct)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-rose-400">Top 5 Losers (Biggest Drags)</h2>
            <span className="text-xs text-slate-400">By unrealized ₹ loss</span>
          </div>
          <div className="space-y-2.5">
            {top_losers.map((h) => (
              <div
                key={h.instrument}
                className="flex items-center justify-between rounded-lg border border-rose-500/15 bg-slate-950/60 px-3.5 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{h.symbol}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {h.sector}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {h.qty} qty · Avg {formatINR(h.avg_price, 2)} → Live {formatINR(h.ltp, 2)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-rose-400">{formatSignedINR(h.net_pnl)}</div>
                  <div className="text-xs text-rose-400/80">{formatPct(h.net_chg_pct)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
