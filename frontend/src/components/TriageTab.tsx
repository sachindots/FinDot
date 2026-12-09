import { AlertTriangle, PieChart, ShieldAlert, TrendingDown } from 'lucide-react';
import type { Holding, LaggardsData } from '../types';
import { formatINR, formatPct, formatSignedINR, triageBadgeClass } from '../utils';

interface Props {
  data: LaggardsData;
}

function StockTriageCard({ h }: { h: Holding }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-zinc-950/70 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-white">{h.symbol}</span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${triageBadgeClass(
                h.triage_status
              )}`}
            >
              {h.triage_status}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-zinc-400">
            {h.sector} · Weight {h.weight_pct.toFixed(2)}%
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold text-rose-400">{formatSignedINR(h.net_pnl)}</div>
          <div className="text-xs text-rose-400/80">{formatPct(h.net_chg_pct)}</div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[#111114] p-2.5 text-[11px]">
        <div>
          <div className="text-zinc-500">Avg / Live</div>
          <div className="text-zinc-200">
            {formatINR(h.avg_price, 0)} → {formatINR(h.ltp, 0)}
          </div>
        </div>
        <div>
          <div className="text-zinc-500">52W High</div>
          <div className="text-zinc-200">
            {h.week52_high ? formatINR(h.week52_high, 0) : '—'}
          </div>
        </div>
        <div>
          <div className="text-zinc-500">Off 52W High</div>
          <div className="font-medium text-rose-400">
            {formatPct(h.drawdown_from_52w_pct, false)}
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-xs text-zinc-400">{h.triage_reason}</p>
    </div>
  );
}

export function TriageTab({ data }: Props) {
  const { summary, critical, review, deep_drawdown, concentration_heavy, tiny_tail } = data;

  return (
    <div className="space-y-6">
      {/* Triage KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-4">
          <div className="flex items-center justify-between text-xs text-rose-300">
            <span>Critical Laggards</span>
            <ShieldAlert className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-rose-400">{summary.critical_count}</div>
          <div className="mt-1 text-xs text-zinc-400">
            Down &ge;20% or deep 52W drawdown
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-4">
          <div className="flex items-center justify-between text-xs text-amber-300">
            <span>Review Candidates</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-300">{summary.review_count}</div>
          <div className="mt-1 text-xs text-zinc-400">Down 10%–20% from cost</div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Loser Drag</span>
            <TrendingDown className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-rose-400">
            {formatSignedINR(summary.total_loser_drag)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            vs {formatSignedINR(summary.total_winner_gain)} from winners
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Portfolio Tail (&lt;1% wt)</span>
            <PieChart className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-white">{summary.tiny_tail_count}</div>
          <div className="mt-1 text-xs text-zinc-400">
            Small positions to consolidate or trim
          </div>
        </div>
      </div>

      {/* Critical Laggards */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-rose-400">
            Critical Laggards — Immediate Review ({critical.length})
          </h2>
          <p className="text-xs text-zinc-400">
            Stocks down heavily from your buy price and/or deep off 52-week highs. Check fundamentals, stop-loss rules, or tax-loss harvesting against your ₹4.04L STCG.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {critical.map((h) => (
            <StockTriageCard key={h.instrument} h={h} />
          ))}
        </div>
      </div>

      {/* Review Laggards */}
      {review.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-amber-300">
              Underperformers to Review ({review.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Down 10%–20% from average cost — decide whether to average down, hold, or rotate into stronger leaders.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {review.map((h) => (
              <StockTriageCard key={h.instrument} h={h} />
            ))}
          </div>
        </div>
      )}

      {/* Concentration vs Tiny Tail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
          <h2 className="mb-1 text-base font-semibold text-white">
            High-Conviction / Concentration (&ge;5% weight)
          </h2>
          <p className="mb-3 text-xs text-zinc-400">
            Your top holdings that drive the majority of portfolio movement
          </p>
          <div className="space-y-2">
            {concentration_heavy.map((h) => (
              <div
                key={h.instrument}
                className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{h.symbol}</span>
                  <span className="ml-2 text-zinc-400">{h.sector}</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-medium text-sky-400">{h.weight_pct.toFixed(2)}%</span>
                  <span className="text-zinc-300">{formatINR(h.current_value)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
          <h2 className="mb-1 text-base font-semibold text-white">
            Tiny Tail Positions (&lt;1% weight — {tiny_tail.length} stocks)
          </h2>
          <p className="mb-3 text-xs text-zinc-400">
            Even if these double, they barely move the needle on a ₹16L portfolio — prime candidates to consolidate
          </p>
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {tiny_tail.map((h) => (
              <div
                key={h.instrument}
                className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{h.symbol}</span>
                  <span className="ml-2 text-zinc-500">
                    {formatINR(h.current_value)} ({h.weight_pct.toFixed(2)}%)
                  </span>
                </div>
                <span className={h.net_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatSignedINR(h.net_pnl)} ({formatPct(h.net_chg_pct)})
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Deep 52W Drawdowns Table */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <h2 className="mb-1 text-base font-semibold text-white">
          Deep 52-Week Drawdowns (&ge;20% Off Peak — {deep_drawdown.length} stocks)
        </h2>
        <p className="mb-3 text-xs text-zinc-400">
          Live NSE price vs 52-week high — helps spot broken trends vs value traps
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-zinc-400">
                <th className="py-2 font-medium">Stock</th>
                <th className="py-2 font-medium">Sector</th>
                <th className="py-2 text-right font-medium">Live LTP</th>
                <th className="py-2 text-right font-medium">52W High</th>
                <th className="py-2 text-right font-medium">Drawdown</th>
                <th className="py-2 text-right font-medium">Your P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {deep_drawdown.map((h) => (
                <tr key={h.instrument} className="hover:bg-white/[0.03]">
                  <td className="py-2 font-semibold text-white">{h.symbol}</td>
                  <td className="py-2 text-zinc-400">{h.sector}</td>
                  <td className="py-2 text-right text-zinc-200">{formatINR(h.ltp, 2)}</td>
                  <td className="py-2 text-right text-zinc-400">
                    {h.week52_high ? formatINR(h.week52_high, 2) : '—'}
                  </td>
                  <td className="py-2 text-right font-semibold text-rose-400">
                    {formatPct(h.drawdown_from_52w_pct, false)}
                  </td>
                  <td className={`py-2 text-right ${h.net_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatSignedINR(h.net_pnl)} ({formatPct(h.net_chg_pct)})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
