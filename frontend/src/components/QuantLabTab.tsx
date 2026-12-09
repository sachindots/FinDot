import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Activity, GitCompare, Shield, Sparkles } from 'lucide-react';
import type { QuantOverview } from '../types';
import { formatINR, formatPct, pnlColor } from '../utils';
import { GlossaryTooltip } from './GlossaryTooltip';
import { GraphCoach } from './GraphCoach';

interface Props {
  data: QuantOverview & { empty?: boolean };
  scale: number;
  onOpenLesson?: (lessonId: string) => void;
}

const QUADRANT_COLOR: Record<string, string> = {
  'Steady Compounders': '#34d399',
  'High-Beta Leaders': '#38bdf8',
  'Sluggish / Watch': '#fbbf24',
  'High-Risk Laggards': '#fb7185',
};

function scoreBadge(score: number): string {
  if (score >= 75) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (score >= 50) return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  if (score >= 30) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
}

export function QuantLabTab({ data, scale, onOpenLesson }: Props) {
  if (data.empty || !data.metrics || data.metrics.trading_days === undefined) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 bg-[#111114]/60 p-8 text-center text-sm text-zinc-400">
        Import holdings or load the Starter Portfolio to compute 1-Year Quant Risk metrics, Correlations, and Stock Scorecards.
      </div>
    );
  }
  const { metrics, equity_curve, correlation, scorecard } = data;

  const scatterData = scorecard
    .filter((s) => s.ann_volatility_pct !== null)
    .map((s) => ({
      symbol: s.symbol,
      x: s.ann_volatility_pct as number,
      y: s.net_chg_pct,
      z: Math.max(40, s.weight_pct * 45),
      quadrant: s.quadrant,
      health_score: s.health_score,
    }));

  return (
    <div className="space-y-6">
      {/* Quant Risk KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center text-xs text-zinc-400">
            <span>1Y Alpha vs NIFTY</span>
            <GlossaryTooltip term="alpha" />
          </div>
          <div className={`mt-2 text-2xl font-semibold ${pnlColor(metrics.alpha_pct)}`}>
            {formatPct(metrics.alpha_pct)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            Port {formatPct(metrics.annualized_return_pct)} vs NIFTY {formatPct(metrics.benchmark_return_pct)}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center text-xs text-zinc-400">
            <span>Sharpe / Sortino</span>
            <GlossaryTooltip term="sharpe" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-sky-400">
            {metrics.sharpe_ratio.toFixed(2)}{' '}
            <span className="text-sm font-normal text-zinc-400">/ {metrics.sortino_ratio.toFixed(2)}</span>
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">Risk-free rate: 6.5% T-Bill</div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center text-xs text-zinc-400">
            <span>Portfolio Beta</span>
            <GlossaryTooltip term="beta" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-white">{metrics.beta.toFixed(2)}</div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {metrics.beta < 1 ? 'Lower market sensitivity' : 'Higher market sensitivity'}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center text-xs text-zinc-400">
            <span>Ann. Volatility</span>
            <GlossaryTooltip term="volatility" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-300">
            {metrics.annualized_volatility_pct.toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            vs NIFTY {metrics.benchmark_volatility_pct.toFixed(1)}%
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center text-xs text-zinc-400">
            <span>Max Drawdown (1Y)</span>
            <GlossaryTooltip term="drawdown" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-rose-400">
            {metrics.max_drawdown_pct.toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            vs NIFTY {metrics.benchmark_max_drawdown_pct.toFixed(1)}%
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/20 bg-rose-950/15 p-4">
          <div className="flex items-center justify-between text-xs text-rose-300">
            <span className="flex items-center">
              <span>95% VaR (1-Day)</span>
              <GlossaryTooltip term="var" />
            </span>
            <Shield className="h-3.5 w-3.5 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-rose-400">
            {formatINR(metrics.var_95_1d_inr * scale)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {metrics.var_95_1d_pct.toFixed(2)}% daily · 1M: {formatINR(metrics.var_95_1m_inr * scale)}
          </div>
        </div>
      </div>

      {/* Equity Curve + Drawdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Activity className="h-4 w-4 text-sky-400" />
                <span>1-Year Backtest: Portfolio vs. NIFTY 50 (Base = 100)</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Current portfolio weights simulated over {metrics.trading_days} NSE trading days
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={equity_curve}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => String(d).slice(5)}
                  minTickGap={35}
                  stroke="#64748b"
                  fontSize={11}
                />
                <YAxis domain={['auto', 'auto']} stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="portfolio"
                  name="Your Portfolio"
                  stroke="#34d399"
                  strokeWidth={2.2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="nifty50"
                  name="NIFTY 50"
                  stroke="#94a3b8"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <GraphCoach chartId="equity_curve" onOpenLesson={onOpenLesson} />
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-5">
          <h2 className="mb-1 text-base font-semibold text-white">Underwater Drawdown Curve</h2>
          <p className="mb-3 text-xs text-zinc-400">
            Peak-to-trough decline comparison vs. NIFTY 50
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equity_curve}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => String(d).slice(5)}
                  minTickGap={40}
                  stroke="#64748b"
                  fontSize={11}
                />
                <YAxis
                  tickFormatter={(v) => `${v}%`}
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
                  formatter={(v: unknown, name: unknown) => [`${Number(v).toFixed(2)}%`, String(name)]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="portfolio_dd"
                  name="Portfolio DD"
                  stroke="#38bdf8"
                  fill="#38bdf8"
                  fillOpacity={0.2}
                />
                <Area
                  type="monotone"
                  dataKey="nifty50_dd"
                  name="NIFTY 50 DD"
                  stroke="#fb7185"
                  fill="#fb7185"
                  fillOpacity={0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <GraphCoach chartId="underwater_drawdown" onOpenLesson={onOpenLesson} />
        </div>
      </div>

      {/* Risk vs Return Quadrant + Correlation Clusters */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-7">
          <h2 className="mb-1 text-base font-semibold text-white">
            Risk vs. Return Quadrant (Volatility vs. Net P&amp;L %)
          </h2>
          <p className="mb-3 text-xs text-zinc-400">
            Bubble size = portfolio weight. Top-left = Steady Compounders; Bottom-right = High-Risk Laggards.
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name="Ann. Volatility"
                  unit="%"
                  stroke="#94a3b8"
                  fontSize={11}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="Net P&L"
                  unit="%"
                  stroke="#94a3b8"
                  fontSize={11}
                />
                <ZAxis type="number" dataKey="z" range={[40, 320]} />
                <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                <ReferenceLine x={32} stroke="#475569" strokeDasharray="3 3" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload;
                    return (
                      <div className="rounded-lg border border-white/10 bg-[#111114] p-2.5 text-xs shadow-xl">
                        <div className="font-semibold text-white">{p.symbol}</div>
                        <div className="text-zinc-400">{p.quadrant}</div>
                        <div className="mt-1">Net P&amp;L: {formatPct(p.y)}</div>
                        <div>Volatility: {p.x.toFixed(1)}%</div>
                        <div>Health Score: {p.health_score}/100</div>
                      </div>
                    );
                  }}
                />
                <Scatter data={scatterData}>
                  {scatterData.map((entry) => (
                    <Cell
                      key={entry.symbol}
                      fill={QUADRANT_COLOR[entry.quadrant] || '#94a3b8'}
                      fillOpacity={0.85}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-zinc-400">
            {Object.entries(QUADRANT_COLOR).map(([label, color]) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                <span>{label}</span>
              </span>
            ))}
          </div>
          <GraphCoach chartId="risk_return_quadrant" onOpenLesson={onOpenLesson} />
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <GitCompare className="h-4 w-4 text-amber-400" />
                <span>Hidden Correlation Clusters</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Avg pairwise correlation: <strong className="text-zinc-200">{correlation.avg_pairwise_correlation}</strong> (well diversified &lt;0.30)
              </p>
            </div>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {correlation.high_risk_pairs.map((p) => (
              <div
                key={`${p.stock_a}-${p.stock_b}`}
                className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{p.stock_a}</span>
                  <span className="mx-1.5 text-zinc-500">↔</span>
                  <span className="font-semibold text-white">{p.stock_b}</span>
                  <div className="text-[10px] text-zinc-500">
                    Combined weight: {p.combined_weight_pct.toFixed(2)}%
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    p.correlation >= 0.75
                      ? 'bg-rose-500/15 text-rose-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  r = {p.correlation.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
          <GraphCoach chartId="correlation_clusters" onOpenLesson={onOpenLesson} />
        </div>
      </div>

      {/* Multi-Factor Stock Health Scorecard Table */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <span>Multi-Factor Stock Health Scorecard (0–100)</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Composite score combining Trend (50/200 DMA), 6M Relative Strength vs NIFTY, Volatility/Drawdown Risk, and Cost P&amp;L
            </p>
          </div>
        </div>
        <div className="max-h-[460px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-950 text-zinc-400">
              <tr className="border-b border-white/[0.07]">
                <th className="px-3 py-2.5 font-medium">Stock</th>
                <th className="px-3 py-2.5 font-medium">Score</th>
                <th className="px-3 py-2.5 font-medium">Trend Regime</th>
                <th className="px-3 py-2.5 text-right font-medium">RSI (14)</th>
                <th className="px-3 py-2.5 text-right font-medium">6M vs NIFTY</th>
                <th className="px-3 py-2.5 text-right font-medium">Beta</th>
                <th className="px-3 py-2.5 text-right font-medium">Volatility</th>
                <th className="px-3 py-2.5 text-right font-medium">Your P&amp;L %</th>
                <th className="px-3 py-2.5 font-medium">Quadrant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {scorecard.map((s) => (
                <tr key={s.instrument} className="hover:bg-white/[0.03]">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-white">{s.symbol}</div>
                    <div className="text-[10px] text-zinc-500">{s.sector}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-xs font-bold ${scoreBadge(
                        s.health_score
                      )}`}
                    >
                      {s.health_score}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-zinc-300">{s.trend_regime}</td>
                  <td
                    className={`px-3 py-2.5 text-right font-medium ${
                      (s.rsi14 ?? 50) >= 70
                        ? 'text-amber-300'
                        : (s.rsi14 ?? 50) <= 30
                        ? 'text-rose-400'
                        : 'text-zinc-300'
                    }`}
                  >
                    {s.rsi14 !== null ? s.rsi14.toFixed(1) : '—'}
                  </td>
                  <td className={`px-3 py-2.5 text-right font-medium ${pnlColor(s.rel_strength_6m ?? 0)}`}>
                    {formatPct(s.rel_strength_6m)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-zinc-300">
                    {s.beta !== null ? s.beta.toFixed(2) : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right text-zinc-300">
                    {s.ann_volatility_pct !== null ? `${s.ann_volatility_pct.toFixed(1)}%` : '—'}
                  </td>
                  <td className={`px-3 py-2.5 text-right font-medium ${pnlColor(s.net_chg_pct)}`}>
                    {formatPct(s.net_chg_pct)}
                  </td>
                  <td className="px-3 py-2.5 text-zinc-300">{s.quadrant}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
