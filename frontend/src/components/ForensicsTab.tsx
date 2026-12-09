import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Brain, Calculator, CheckSquare, Square, TrendingUp } from 'lucide-react';
import type { BehavioralForensics } from '../types';
import { formatINR, formatPct, formatSignedINR, pnlColor } from '../utils';
import { GlossaryTooltip } from './GlossaryTooltip';
import { GraphCoach } from './GraphCoach';

interface Props {
  data: BehavioralForensics & { empty?: boolean };
  scale: number;
  onOpenLesson?: (lessonId: string) => void;
}

export function ForensicsTab({ data, scale, onOpenLesson }: Props) {
  const { edge, disposition, horizon_buckets, cumulative_monthly, tax_harvesting } = data;
  const [selectedTaxSyms, setSelectedTaxSyms] = useState<string[]>(() =>
    (tax_harvesting?.candidates || []).slice(0, 6).map((c) => c.symbol)
  );

  const toggleTaxSym = (sym: string) => {
    setSelectedTaxSyms((prev) =>
      prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
    );
  };

  const selectedTaxStats = useMemo(() => {
    const picked = (tax_harvesting?.candidates || []).filter((c) => selectedTaxSyms.includes(c.symbol));
    const totalLoss = picked.reduce((acc, c) => acc + c.unrealized_loss, 0);
    const estSave = Math.min(Math.abs(totalLoss), Math.max(0, tax_harvesting?.realized_stcg_pool || 0)) * ((tax_harvesting?.stcg_tax_rate_pct || 20) / 100);
    return { count: picked.length, totalLoss, estSave };
  }, [selectedTaxSyms, tax_harvesting]);

  const scaledMonthly = useMemo(
    () =>
      (cumulative_monthly || []).map((m) => ({
        ...m,
        cumulative_pl: Math.round(m.cumulative_pl * scale),
        monthly_pl: Math.round(m.monthly_pl * scale),
      })),
    [cumulative_monthly, scale]
  );

  const scaledHorizons = useMemo(
    () =>
      (horizon_buckets || []).map((b) => ({
        ...b,
        total_pl_scaled: Math.round(b.total_pl * scale),
      })),
    [horizon_buckets, scale]
  );

  if (data.empty || !edge || edge.profit_factor === undefined) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 bg-[#111114]/60 p-8 text-center text-sm text-zinc-400">
        No closed/realized trade history yet. Load the ₹5L Starter Portfolio or upload an IIFL Realized P&amp;L workbook to unlock Behavioral Forensics &amp; Disposition Bias analysis.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Disposition Effect Banner */}
      <div className="rounded-xl border border-amber-500/30 bg-gradient-to-r from-amber-950/30 via-slate-900 to-slate-900 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Brain className="h-4 w-4" />
              <span>Behavioral Finance Finding — Disposition Effect</span>
              <GlossaryTooltip term="disposition" />
            </div>
            <p className="mt-2 text-sm text-zinc-200">{disposition.verdict}</p>
          </div>
          <div className="flex gap-4">
            <div className="rounded-lg border border-white/[0.07] bg-zinc-950/80 px-4 py-2.5 text-center">
              <div className="text-[11px] text-zinc-400">Avg Win Hold</div>
              <div className="text-xl font-bold text-emerald-400">
                {disposition.avg_win_hold_days}d
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-zinc-950/80 px-4 py-2.5 text-center">
              <div className="text-[11px] text-zinc-400">Avg Loss Hold</div>
              <div className="text-xl font-bold text-rose-400">
                {disposition.avg_loss_hold_days}d
              </div>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-4 py-2.5 text-center">
              <div className="text-[11px] text-amber-300">Bias Ratio</div>
              <div className="text-xl font-bold text-amber-300">
                {disposition.disposition_ratio}x
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Trading Edge KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Profit Factor</div>
          <div className="mt-2 text-2xl font-semibold text-emerald-400">
            {edge.profit_factor.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            Gross Profit / Gross Loss (&gt;1.5 is strong)
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Trade Expectancy</div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(edge.expectancy_inr)}`}>
            {formatSignedINR(edge.expectancy_inr * scale)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">Average net profit per closed lot</div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Payoff Ratio (Avg W / Avg L)</div>
          <div className="mt-2 text-2xl font-semibold text-white">
            {edge.payoff_ratio.toFixed(2)}x
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            Win {formatINR(edge.avg_win_inr * scale)} vs Loss {formatINR(edge.avg_loss_inr * scale)}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Longest Streaks</div>
          <div className="mt-2 text-2xl font-semibold text-white">
            <span className="text-emerald-400">{edge.max_win_streak}W</span>
            <span className="mx-2 text-slate-600">/</span>
            <span className="text-rose-400">{edge.max_loss_streak}L</span>
          </div>
          <div className="mt-1 text-xs text-zinc-400">Max consecutive winning vs losing lots</div>
        </div>
      </div>

      {/* Holding Horizon & Cumulative Realized Curve */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-6">
          <h2 className="mb-1 text-base font-semibold text-white">
            Net P&amp;L by Holding Horizon (Edge Discovery)
          </h2>
          <p className="mb-4 text-xs text-zinc-400">
            Shows which holding periods actually generate profits vs. where losses accumulate
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scaledHorizons}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="bucket" stroke="#94a3b8" fontSize={12} />
                <YAxis
                  tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                  stroke="#64748b"
                  fontSize={11}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                  formatter={(val: unknown) => [formatSignedINR(Number(val)), 'Net P&L']}
                />
                <Bar dataKey="total_pl_scaled" radius={[4, 4, 0, 0]}>
                  {scaledHorizons.map((entry) => (
                    <Cell
                      key={entry.bucket}
                      fill={entry.total_pl_scaled >= 0 ? '#34d399' : '#fb7185'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-2 text-center text-[11px]">
            {horizon_buckets.map((b) => (
              <div key={b.bucket} className="rounded bg-zinc-950/70 p-1.5">
                <div className="font-semibold text-zinc-300">{b.win_rate_pct}% WR</div>
                <div className="text-zinc-500">{b.trades} lots</div>
              </div>
            ))}
          </div>
          <GraphCoach chartId="holding_horizon" onOpenLesson={onOpenLesson} />
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-6">
          <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-white">
            <TrendingUp className="h-4 w-4 text-sky-400" />
            <span>Cumulative Realized Equity Curve (2021–2026)</span>
          </h2>
          <p className="mb-4 text-xs text-zinc-400">
            Running net realized profits booked across all closed positions
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={scaledMonthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="month" minTickGap={30} stroke="#64748b" fontSize={11} />
                <YAxis
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`}
                  stroke="#64748b"
                  fontSize={11}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown) => [formatSignedINR(Number(v)), 'Cumulative Realized P&L']}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative_pl"
                  stroke="#38bdf8"
                  fill="#38bdf8"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <GraphCoach chartId="cumulative_realized" onOpenLesson={onOpenLesson} />
        </div>
      </div>

      {/* Interactive Tax-Loss Harvesting Optimizer */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Calculator className="h-4 w-4 text-emerald-400" />
              <span>Interactive Tax-Loss Harvesting Optimizer ({tax_harvesting.stcg_tax_rate_pct}% STCG Offset)</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Select unrealized losers to offset against realized Short-Term Capital Gains ({formatINR(tax_harvesting.realized_stcg_pool * scale)} pool)
            </p>
          </div>
          <div className="flex items-center gap-4 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-2.5">
            <div>
              <div className="text-[11px] text-zinc-400">Selected Loss ({selectedTaxStats.count})</div>
              <div className="text-base font-bold text-rose-400">
                {formatSignedINR(selectedTaxStats.totalLoss * scale)}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-700" />
            <div>
              <div className="text-[11px] text-emerald-300">Est. Tax Saved</div>
              <div className="text-base font-bold text-emerald-400">
                {formatINR(selectedTaxStats.estSave * scale)}
              </div>
            </div>
          </div>
        </div>

        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-950 text-zinc-400">
              <tr className="border-b border-white/[0.07]">
                <th className="px-3 py-2 font-medium">Harvest</th>
                <th className="px-3 py-2 font-medium">Stock</th>
                <th className="px-3 py-2 font-medium">Sector</th>
                <th className="px-3 py-2 text-right font-medium">Unrealized Loss</th>
                <th className="px-3 py-2 text-right font-medium">Loss %</th>
                <th className="px-3 py-2 text-right font-medium">Off 52W High</th>
                <th className="px-3 py-2 text-right font-medium">Est. Tax Saved</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {tax_harvesting.candidates.map((c) => {
                const checked = selectedTaxSyms.includes(c.symbol);
                return (
                  <tr
                    key={c.symbol}
                    onClick={() => toggleTaxSym(c.symbol)}
                    className={`cursor-pointer hover:bg-white/[0.03] ${
                      checked ? 'bg-emerald-950/15' : ''
                    }`}
                  >
                    <td className="px-3 py-2 text-sky-400">
                      {checked ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4 text-slate-600" />}
                    </td>
                    <td className="px-3 py-2 font-semibold text-white">{c.symbol}</td>
                    <td className="px-3 py-2 text-zinc-400">{c.sector}</td>
                    <td className="px-3 py-2 text-right font-medium text-rose-400">
                      {formatSignedINR(c.unrealized_loss * scale)}
                    </td>
                    <td className="px-3 py-2 text-right text-rose-400/80">
                      {formatPct(c.loss_pct)}
                    </td>
                    <td className="px-3 py-2 text-right text-zinc-400">
                      {formatPct(c.drawdown_from_52w_pct, false)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-400">
                      {formatINR(c.est_tax_saving_stcg * scale)}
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
