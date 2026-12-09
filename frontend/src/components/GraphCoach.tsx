import { useState } from 'react';
import { BookOpen, CheckCircle2, RefreshCw, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { GraphGuide, GraphInsight } from '../types';

interface Props {
  chartId: string;
  onOpenLesson?: (lessonId: string) => void;
}

export function GraphCoach({ chartId, onOpenLesson }: Props) {
  const [mode, setMode] = useState<'closed' | 'guide' | 'ai'>('closed');
  const [guide, setGuide] = useState<GraphGuide | null>(null);
  const [insight, setInsight] = useState<GraphInsight | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openGuide = async () => {
    if (mode === 'guide') {
      setMode('closed');
      return;
    }
    setMode('guide');
    if (guide) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/ai/graph-guide/${encodeURIComponent(chartId)}`);
      if (!res.ok) throw new Error('Failed to load chart guide');
      setGuide(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load guide');
    } finally {
      setLoading(false);
    }
  };

  const openAI = async (forceRefresh = false) => {
    if (mode === 'ai' && !forceRefresh) {
      setMode('closed');
      return;
    }
    setMode('ai');
    if (insight && !forceRefresh) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/ai/graph-insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chart_id: chartId, force_refresh: forceRefresh }),
      });
      if (!res.ok) throw new Error('Failed to generate AI insight');
      setInsight(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to generate insight');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-3 border-t border-white/[0.07] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openGuide}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              mode === 'guide'
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-white/10 bg-zinc-950/70 text-zinc-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            <BookOpen className="h-3 w-3" />
            <span>Learn This Graph</span>
          </button>

          <button
            type="button"
            onClick={() => openAI(false)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              mode === 'ai'
                ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                : 'border-violet-500/30 bg-violet-950/30 text-violet-300 hover:border-violet-400/60'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>AI Insight</span>
          </button>
        </div>

        {mode !== 'closed' && (
          <button
            type="button"
            onClick={() => setMode('closed')}
            className="text-zinc-500 hover:text-zinc-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {mode === 'guide' && (
        <div className="mt-2.5 rounded-lg border border-sky-500/25 bg-zinc-950/80 p-3.5 text-xs">
          {loading ? (
            <div className="text-zinc-400">Loading graph guide...</div>
          ) : error ? (
            <div className="text-rose-400">{error}</div>
          ) : (
            guide && (
              <div className="space-y-2">
                <div className="font-semibold text-sky-300">{guide.title} — Beginner Guide</div>
                <p className="text-zinc-300">
                  <strong className="text-zinc-200">What it shows:</strong> {guide.what_it_measures}
                </p>
                <p className="text-zinc-300">
                  <strong className="text-zinc-200">How to read it:</strong> {guide.how_to_read}
                </p>
                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                  <div className="rounded bg-emerald-950/30 p-2 text-[11px] text-emerald-200">
                    <strong className="block text-emerald-400">Healthy Sign</strong>
                    {guide.healthy_sign}
                  </div>
                  <div className="rounded bg-rose-950/30 p-2 text-[11px] text-rose-200">
                    <strong className="block text-rose-400">Warning Sign</strong>
                    {guide.warning_sign}
                  </div>
                </div>
                {onOpenLesson && (
                  <button
                    type="button"
                    onClick={() => onOpenLesson(guide.related_lesson_id)}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                  >
                    <BookOpen className="h-3 w-3" />
                    <span>Open Related 2-Min Lesson &rarr;</span>
                  </button>
                )}
              </div>
            )
          )}
        </div>
      )}

      {mode === 'ai' && (
        <div className="mt-2.5 rounded-lg border border-violet-500/30 bg-violet-950/15 p-3.5 text-xs">
          {loading ? (
            <div className="flex items-center gap-2 text-violet-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              <span>Analyzing this chart for your portfolio...</span>
            </div>
          ) : error ? (
            <div className="text-rose-400">{error}</div>
          ) : (
            insight && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="font-semibold text-violet-200">{insight.headline}</div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">
                      {insight.provider_used}
                    </span>
                    <button
                      type="button"
                      onClick={() => openAI(true)}
                      title="Regenerate insight"
                      className="text-zinc-400 hover:text-violet-300"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <ul className="space-y-1 text-zinc-300">
                  {insight.key_observations.map((obs, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>

                <div className="rounded bg-zinc-950/70 p-2.5 text-[11px] text-zinc-300">
                  <strong className="text-sky-300">Beginner Takeaway: </strong>
                  {insight.beginner_takeaway}
                </div>

                {insight.review_checklist.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-emerald-300">Self-Review Checklist</div>
                    {insight.review_checklist.map((item, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-[11px] text-zinc-300">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-zinc-500">
                  <span>{insight.disclaimer}</span>
                  {onOpenLesson && (
                    <button
                      type="button"
                      onClick={() => onOpenLesson(insight.related_lesson_id)}
                      className="font-semibold text-sky-400 hover:text-sky-300"
                    >
                      Study Lesson &rarr;
                    </button>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
