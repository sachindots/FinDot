import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { DailyBrief } from '../types';
import { formatINR, formatPct, formatSignedINR, pnlColor } from '../utils';

interface Props {
  brief: DailyBrief;
  scale: number;
  onOpenLesson: (lessonId: string) => void;
  onOpenUpload: () => void;
  onNavigateTab: (tab: string) => void;
  onRefreshBrief: () => void;
}

function severityStyle(sev: string): string {
  switch (sev) {
    case 'critical':
      return 'border-rose-500/30 bg-rose-950/20';
    case 'warning':
      return 'border-amber-500/30 bg-amber-950/15';
    case 'positive':
      return 'border-emerald-500/30 bg-emerald-950/15';
    default:
      return 'border-sky-500/25 bg-sky-950/15';
  }
}

export function BriefTab({
  brief,
  scale,
  onOpenLesson,
  onOpenUpload,
  onNavigateTab,
  onRefreshBrief,
}: Props) {
  const { market_pulse, portfolio_snapshot, insights, lesson_of_day, learning_progress } = brief;

  const markRead = async (id: number) => {
    await apiFetch(`/api/insights/${id}/read`, { method: 'POST' });
    onRefreshBrief();
  };

  return (
    <div className="space-y-6">
      {/* Market Mood Banner */}
      <div className="rounded-xl border border-white/[0.07] bg-gradient-to-r from-slate-900 via-slate-900 to-sky-950/30 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-400">
              <Compass className="h-4 w-4" />
              <span>Today&apos;s Indian Market Mood · {market_pulse.mood.label}</span>
            </div>
            <p className="mt-2 text-sm text-zinc-200">{market_pulse.mood.guidance}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('pulse')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
          >
            <span>Explore Market &amp; Stocks</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {market_pulse.indices.map((idx) => (
            <div key={idx.symbol} className="rounded-lg border border-white/[0.07] bg-zinc-950/70 px-3 py-2">
              <div className="text-[11px] font-medium text-zinc-400">{idx.name}</div>
              <div className="mt-0.5 text-sm font-bold text-white">
                {idx.ltp.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <div className={`text-[11px] font-medium ${pnlColor(idx.day_change_pct)}`}>
                {formatPct(idx.day_change_pct)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Plain-English Portfolio Snapshot */}
      {!brief.has_holdings ? (
        <div className="rounded-xl border border-dashed border-sky-500/40 bg-[#111114]/70 p-8 text-center">
          <h2 className="text-lg font-semibold text-white">Welcome! Import Your Portfolio to Begin</h2>
          <p className="mx-auto mt-2 max-w-lg text-xs text-zinc-400">
            Upload your holdings CSV from Zerodha, Groww, Upstox, Angel One, or IIFL — or load our ₹5,00,000 starter portfolio to explore live NSE analytics and personalized lessons.
          </p>
          <button
            type="button"
            onClick={onOpenUpload}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Upload className="h-4 w-4" />
            <span>Import Broker CSV / Load Starter</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
            <div className="text-xs text-zinc-400">Your Money at Work</div>
            <div className="mt-2 text-2xl font-bold text-white">
              {formatINR(portfolio_snapshot.current_value * scale)}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Invested {formatINR(portfolio_snapshot.invested * scale)} across{' '}
              {portfolio_snapshot.holdings_count} NSE stocks
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
            <div className="text-xs text-zinc-400">Overall Profit / Loss</div>
            <div className={`mt-2 text-2xl font-bold ${pnlColor(portfolio_snapshot.net_pnl)}`}>
              {formatSignedINR(portfolio_snapshot.net_pnl * scale)}
            </div>
            <div className={`mt-1 text-xs font-medium ${pnlColor(portfolio_snapshot.net_chg_pct)}`}>
              {formatPct(portfolio_snapshot.net_chg_pct)} since purchase
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
            <div className="text-xs text-zinc-400">Today&apos;s Move</div>
            <div className={`mt-2 text-2xl font-bold ${pnlColor(portfolio_snapshot.day_pnl)}`}>
              {formatSignedINR(portfolio_snapshot.day_pnl * scale)}
            </div>
            <div className={`mt-1 text-xs font-medium ${pnlColor(portfolio_snapshot.day_chg_pct)}`}>
              {formatPct(portfolio_snapshot.day_chg_pct)} today
            </div>
          </div>
        </div>
      )}

      {/* Personalized Insights Feed + Lesson of the Day */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>Personalized Insights From Your Portfolio</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Auto-generated observations from your holdings and trade patterns — click any lesson to learn the concept behind it.
              </p>
            </div>
            <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-300">
              {brief.unread_insights_count} unread
            </span>
          </div>

          <div className="space-y-3">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className={`rounded-xl border p-4 transition-opacity ${severityStyle(ins.severity)} ${
                  ins.is_read ? 'opacity-70' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-zinc-950/80 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                        {ins.category}
                      </span>
                      {ins.severity === 'critical' && (
                        <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-white">{ins.title}</h3>
                  </div>
                  {!ins.is_read && (
                    <button
                      type="button"
                      onClick={() => markRead(ins.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-zinc-950/60 px-2 py-1 text-[10px] text-zinc-300 hover:text-white"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Got it</span>
                    </button>
                  )}
                </div>

                <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">{ins.body}</p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {ins.linked_symbols.map((sym) => (
                      <span
                        key={sym}
                        className="rounded bg-zinc-950/80 px-2 py-0.5 text-[10px] font-semibold text-sky-300"
                      >
                        {sym}
                      </span>
                    ))}
                  </div>
                  {ins.linked_lesson_id && (
                    <button
                      type="button"
                      onClick={() => onOpenLesson(ins.linked_lesson_id!)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Read 2-Min Lesson &rarr;</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Lesson of the Day & Today's Movers */}
        <div className="space-y-4 lg:col-span-4">
          {lesson_of_day && (
            <div className="rounded-xl border border-violet-500/30 bg-gradient-to-br from-slate-900 to-violet-950/30 p-5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                <span>Lesson of the Day</span>
                <span>{lesson_of_day.read_time_min} min read</span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-white">{lesson_of_day.title}</h3>
              <p className="mt-1.5 text-xs text-zinc-300">{lesson_of_day.summary}</p>

              <div className="mt-4">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Curriculum Progress</span>
                  <span>
                    {learning_progress.completed_count}/{learning_progress.total_lessons} (
                    {learning_progress.completion_pct}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-violet-400"
                    style={{ width: `${learning_progress.completion_pct}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenLesson(lesson_of_day.id)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-violet-500 py-2 text-xs font-semibold text-white hover:bg-violet-400"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Start Lesson &amp; Quiz</span>
              </button>
            </div>
          )}

          {brief.has_holdings && (
            <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Today&apos;s Movers in Your Portfolio
              </h3>
              <div className="mt-3 space-y-2">
                {portfolio_snapshot.top_gainers_today.map((m) => (
                  <div key={m.symbol} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-white">
                      <TrendingUp className="h-3 w-3 text-emerald-400" />
                      {m.symbol}
                    </span>
                    <span className={pnlColor(m.day_chg_pct)}>{formatPct(m.day_chg_pct)}</span>
                  </div>
                ))}
                <div className="my-1.5 h-px bg-zinc-800" />
                {portfolio_snapshot.top_losers_today.map((m) => (
                  <div key={m.symbol} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-white">
                      <TrendingDown className="h-3 w-3 text-rose-400" />
                      {m.symbol}
                    </span>
                    <span className={pnlColor(m.day_chg_pct)}>{formatPct(m.day_chg_pct)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
