import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Search } from 'lucide-react';
import type { RealizedData } from '../types';
import { formatINR, formatSignedINR, pnlColor } from '../utils';
import { GraphCoach } from './GraphCoach';

interface Props {
  data: RealizedData;
  onOpenLesson?: (lessonId: string) => void;
}

export function RealizedTab({ data, onOpenLesson }: Props) {
  const [search, setSearch] = useState('');
  const { summary, charges, yearly, top_winners, top_losers, trades } = data;

  const filteredTrades = trades.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return t.scrip_name.toLowerCase().includes(q) || (t.isin || '').toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      {/* Realized KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Net Realized P&amp;L</div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(summary.total_pl)}`}>
            {formatSignedINR(summary.total_pl)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            {summary.total_trades} closed lots · {summary.unique_scrips} scrips
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Short-Term (STCG)</div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(summary.st_pl)}`}>
            {formatSignedINR(summary.st_pl)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Held &lt; 12 months</div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Long-Term (LTCG)</div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(summary.lt_pl)}`}>
            {formatSignedINR(summary.lt_pl)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">Held &ge; 12 months</div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Trade Win Rate</div>
          <div className="mt-2 text-2xl font-semibold text-white">
            {summary.win_rate_pct.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            {summary.win_trades}W / {summary.loss_trades}L · Avg {summary.avg_holding_days}d hold
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="text-xs text-zinc-400">Total Statutory Charges</div>
          <div className="mt-2 text-2xl font-semibold text-amber-300">
            {formatINR(summary.total_charges)}
          </div>
          <div className="mt-1 text-xs text-zinc-500">STT, GST, Stamp Duty, SEBI</div>
        </div>
      </div>

      {/* Yearly Chart + Charges */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-8">
          <h2 className="mb-1 text-base font-semibold text-white">
            Yearly Realized P&amp;L (STCG vs LTCG)
          </h2>
          <p className="mb-4 text-xs text-zinc-400">Realized profit and loss grouped by sell year</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={yearly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="year" stroke="#94a3b8" fontSize={12} />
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
                  formatter={(val: unknown, name: unknown) => [formatSignedINR(Number(val)), String(name)]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="st_pl" name="Short-Term P&L" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="lt_pl" name="Long-Term P&L" fill="#a78bfa" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <GraphCoach chartId="yearly_realized" onOpenLesson={onOpenLesson} />
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-4">
          <h2 className="mb-3 text-base font-semibold text-white">Charges Breakdown</h2>
          <div className="space-y-3">
            {charges.map((c) => {
              const pct = summary.total_charges ? (c.amount / summary.total_charges) * 100 : 0;
              return (
                <div key={c.charge_type}>
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">{c.charge_type}</span>
                    <span className="font-medium text-white">{formatINR(c.amount, 2)}</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-amber-400"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Realized Scrips */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
          <h2 className="mb-3 text-base font-semibold text-emerald-400">
            Top Realized Winners (All-Time)
          </h2>
          <div className="space-y-2">
            {top_winners.map((s) => (
              <div
                key={s.scrip_name}
                className="flex items-center justify-between rounded-lg bg-zinc-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{s.scrip_name}</span>
                  <span className="ml-2 text-zinc-500">{s.trades} lots</span>
                </div>
                <span className="font-semibold text-emerald-400">
                  {formatSignedINR(s.total_pl)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
          <h2 className="mb-3 text-base font-semibold text-rose-400">
            Biggest Realized Losses (All-Time)
          </h2>
          <div className="space-y-2">
            {top_losers.map((s) => (
              <div
                key={s.scrip_name}
                className="flex items-center justify-between rounded-lg bg-zinc-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{s.scrip_name}</span>
                  <span className="ml-2 text-zinc-500">{s.trades} lots</span>
                </div>
                <span className="font-semibold text-rose-400">{formatSignedINR(s.total_pl)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Searchable Closed Trades Table */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Closed Trade Ledger</h2>
            <p className="text-xs text-zinc-400">Showing up to 250 most recent realized lots</p>
          </div>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Filter scrip or ISIN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-zinc-950 py-1.5 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-950 text-zinc-400">
              <tr className="border-b border-white/[0.07]">
                <th className="px-3 py-2 font-medium">Scrip</th>
                <th className="px-3 py-2 font-medium">Buy Date</th>
                <th className="px-3 py-2 font-medium">Sell Date</th>
                <th className="px-3 py-2 text-right font-medium">Days</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">Buy Val</th>
                <th className="px-3 py-2 text-right font-medium">Sell Val</th>
                <th className="px-3 py-2 text-right font-medium">Net P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredTrades.map((t) => (
                <tr key={t.id} className="hover:bg-white/[0.03]">
                  <td className="px-3 py-2 font-medium text-white">{t.scrip_name}</td>
                  <td className="px-3 py-2 text-zinc-400">{t.buy_date || '—'}</td>
                  <td className="px-3 py-2 text-zinc-400">{t.sell_date || '—'}</td>
                  <td className="px-3 py-2 text-right text-zinc-400">
                    {t.holding_days ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-right text-zinc-300">{t.qty}</td>
                  <td className="px-3 py-2 text-right text-zinc-300">{formatINR(t.buy_value)}</td>
                  <td className="px-3 py-2 text-right text-zinc-300">{formatINR(t.sell_value)}</td>
                  <td className={`px-3 py-2 text-right font-medium ${pnlColor(t.total_pl)}`}>
                    {formatSignedINR(t.total_pl)}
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
