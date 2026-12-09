import { useEffect, useState } from 'react';
import { ArrowRight, RotateCcw, Sliders, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import type { Holding, ScorecardItem, SimulationResult } from '../types';
import { formatINR, formatPct, pnlColor } from '../utils';

interface Props {
  holdings: Holding[];
  scorecard: ScorecardItem[];
  scale: number;
}

export function SimulatorTab({ holdings, scorecard, scale }: Props) {
  const [excluded, setExcluded] = useState<string[]>(() =>
    holdings.filter((h) => h.triage_status === 'Critical Laggard').map((h) => h.symbol)
  );
  const [reallocateTo, setReallocateTo] = useState<string>('nifty');
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [busy, setBusy] = useState(false);

  const runSimulation = async (syms: string[], target: string) => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/analytics/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exclude_symbols: syms, reallocate_to: target }),
      });
      if (res.ok) {
        setResult(await res.json());
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    runSimulation(excluded, reallocateTo);
  }, [excluded, reallocateTo]);

  const toggleSymbol = (sym: string) => {
    setExcluded((prev) =>
      prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
    );
  };

  const applyPreset = (kind: 'critical' | 'tail' | 'bottom10' | 'reset') => {
    if (kind === 'reset') {
      setExcluded([]);
    } else if (kind === 'critical') {
      setExcluded(holdings.filter((h) => h.triage_status === 'Critical Laggard').map((h) => h.symbol));
    } else if (kind === 'tail') {
      setExcluded(holdings.filter((h) => h.weight_pct < 1.0).map((h) => h.symbol));
    } else if (kind === 'bottom10') {
      setExcluded([...scorecard].reverse().slice(0, 10).map((s) => s.symbol));
    }
  };

  const sortedHoldings = [...holdings].sort((a, b) => a.net_chg_pct - b.net_chg_pct);

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Sliders className="h-4 w-4 text-sky-400" />
              <span>Interactive &ldquo;What-If&rdquo; Rebalancing Sandbox</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Select stocks to exit and choose where to rotate the freed capital — recalculates real 1Y Sharpe, Volatility, Beta &amp; Drawdown live
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => applyPreset('critical')}
              className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/50"
            >
              Drop Critical Laggards
            </button>
            <button
              onClick={() => applyPreset('bottom10')}
              className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-950/50"
            >
              Drop Bottom-10 Score
            </button>
            <button
              onClick={() => applyPreset('tail')}
              className="rounded-lg border border-sky-500/30 bg-sky-950/30 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-950/50"
            >
              Prune &lt;1% Tail
            </button>
            <button
              onClick={() => applyPreset('reset')}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Reallocation target */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-4">
          <span className="text-xs font-medium text-zinc-400">Rotate freed capital into:</span>
          {[
            { id: 'nifty', label: 'NIFTY 50 Index ETF' },
            { id: 'top_winners', label: 'Top 5 Winners' },
            { id: 'pro_rata', label: 'Pro-Rata Remaining' },
            { id: 'cash', label: 'Cash / T-Bill (6.5%)' },
          ].map((opt) => (
            <button
              key={opt.id}
              onClick={() => setReallocateTo(opt.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                reallocateTo === opt.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-white/10 bg-zinc-950 text-zinc-300 hover:border-slate-500'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Before vs After Results */}
      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/25 bg-sky-950/15 px-5 py-3 text-xs">
            <div className="flex items-center gap-2 text-sky-300">
              <Sparkles className="h-4 w-4" />
              <span>
                Exiting <strong>{result.excluded_count}</strong> stocks frees{' '}
                <strong>{formatINR(result.freed_capital_inr * scale)}</strong> (
                {result.freed_weight_pct.toFixed(1)}% of portfolio) → rotated into{' '}
                <strong className="uppercase">{result.reallocate_to.replace('_', ' ')}</strong>
              </span>
            </div>
            <span className="text-zinc-400">
              {busy ? 'Recalculating...' : `${result.kept_count} stocks remaining`}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                label: '1Y Ann. Return',
                before: `${result.before.annualized_return_pct.toFixed(2)}%`,
                after: `${result.after.annualized_return_pct.toFixed(2)}%`,
                delta: result.deltas.return_pct,
                suffix: '%',
                higherIsBetter: true,
              },
              {
                label: 'Sharpe Ratio',
                before: result.before.sharpe_ratio.toFixed(2),
                after: result.after.sharpe_ratio.toFixed(2),
                delta: result.deltas.sharpe_ratio,
                suffix: '',
                higherIsBetter: true,
              },
              {
                label: 'Ann. Volatility',
                before: `${result.before.annualized_volatility_pct.toFixed(2)}%`,
                after: `${result.after.annualized_volatility_pct.toFixed(2)}%`,
                delta: result.deltas.volatility_pct,
                suffix: '%',
                higherIsBetter: false,
              },
              {
                label: 'Portfolio Beta',
                before: result.before.beta.toFixed(2),
                after: result.after.beta.toFixed(2),
                delta: result.deltas.beta,
                suffix: '',
                higherIsBetter: false,
              },
              {
                label: 'Max Drawdown',
                before: `${result.before.max_drawdown_pct.toFixed(2)}%`,
                after: `${result.after.max_drawdown_pct.toFixed(2)}%`,
                delta: result.deltas.max_drawdown_pct,
                suffix: '%',
                higherIsBetter: true,
              },
            ].map((m) => {
              const improved = m.higherIsBetter ? m.delta > 0 : m.delta < 0;
              const color =
                m.delta === 0
                  ? 'text-zinc-400'
                  : improved
                  ? 'text-emerald-400'
                  : 'text-rose-400';
              return (
                <div
                  key={m.label}
                  className="rounded-xl border border-white/[0.07] bg-[#111114] p-4"
                >
                  <div className="text-xs text-zinc-400">{m.label}</div>
                  <div className="mt-2 flex items-center gap-2 text-lg font-bold text-white">
                    <span className="text-sm font-normal text-zinc-400">{m.before}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-500" />
                    <span>{m.after}</span>
                  </div>
                  <div className={`mt-1 text-xs font-semibold ${color}`}>
                    {m.delta > 0 ? '+' : ''}
                    {m.delta.toFixed(2)}
                    {m.suffix}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stock Selector Grid */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Click any stock to toggle Exit ({excluded.length} marked for exit)
          </h3>
          <span className="text-xs text-zinc-400">Sorted worst P&amp;L % first</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {sortedHoldings.map((h) => {
            const isOut = excluded.includes(h.symbol);
            return (
              <button
                key={h.instrument}
                onClick={() => toggleSymbol(h.symbol)}
                className={`rounded-lg border px-2.5 py-2 text-left text-xs transition-all ${
                  isOut
                    ? 'border-rose-500/60 bg-rose-950/40 text-rose-200 line-through opacity-80'
                    : 'border-white/[0.07] bg-zinc-950/70 text-zinc-200 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{h.symbol}</span>
                  <span className={`text-[10px] font-medium ${pnlColor(h.net_chg_pct)}`}>
                    {formatPct(h.net_chg_pct)}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] text-zinc-500">
                  Wt {h.weight_pct.toFixed(1)}% · {formatINR(h.current_value * scale)}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
