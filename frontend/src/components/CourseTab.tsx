import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Lightbulb,
  Search,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { CourseChapter, CoursePayload } from '../types';

interface Props {
  data: CoursePayload;
  initialChapterId?: string | null;
  onClearInitialChapter?: () => void;
  onUpdated: () => void;
}

const LEGACY_LESSON_TO_CHAPTER: Record<string, string> = {
  nifty_vix_basics: 'm3_market_regimes',
  pe_and_sectors: 'm2_valuation_ratios',
  market_cap_risk: 'm1_asset_classes',
  over_diversification: 'm5_diversification',
  correlation_clusters: 'm5_diversification',
  risk_adjusted_returns: 'm5_quant_metrics',
  moving_averages: 'm3_indicators',
  rsi_momentum: 'm3_indicators',
  drawdown_math: 'm5_quant_metrics',
  disposition_effect: 'm6_psychology',
  averaging_down_trap: 'm6_psychology',
  indian_tax_harvesting: 'm6_indian_taxes',
};

export function CourseTab({
  data,
  initialChapterId,
  onClearInitialChapter,
  onUpdated,
}: Props) {
  const allChapters = useMemo(
    () => data.modules.flatMap((m) => m.chapters),
    [data.modules]
  );

  const [selectedId, setSelectedId] = useState<string>(() => {
    const firstUnread = allChapters.find((c) => c.status !== 'completed');
    return firstUnread?.id || allChapters[0]?.id || 'm1_compounding';
  });
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    data.modules.forEach((m) => {
      map[m.id] = true;
    });
    return map;
  });
  const [search, setSearch] = useState('');
  const [answers, setAnswers] = useState<number[]>([]);
  const [quizResult, setQuizResult] = useState<{
    correct: number;
    total: number;
    score_pct: number;
    feedback: { is_correct: boolean; explanation: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialChapterId) {
      const mapped = LEGACY_LESSON_TO_CHAPTER[initialChapterId] || initialChapterId;
      if (allChapters.some((c) => c.id === mapped)) {
        setSelectedId(mapped);
      }
      onClearInitialChapter?.();
    }
  }, [initialChapterId, allChapters, onClearInitialChapter]);

  const activeChapter: CourseChapter | undefined = useMemo(
    () => allChapters.find((c) => c.id === selectedId) || allChapters[0],
    [allChapters, selectedId]
  );

  const activeModule = useMemo(
    () => data.modules.find((m) => m.id === activeChapter?.module_id),
    [data.modules, activeChapter]
  );

  useEffect(() => {
    if (activeChapter) {
      setAnswers(new Array(activeChapter.quiz.length).fill(-1));
      setQuizResult(null);
    }
  }, [activeChapter?.id]);

  const activeIndex = allChapters.findIndex((c) => c.id === activeChapter?.id);
  const prevChapter = activeIndex > 0 ? allChapters[activeIndex - 1] : null;
  const nextChapter =
    activeIndex >= 0 && activeIndex < allChapters.length - 1
      ? allChapters[activeIndex + 1]
      : null;

  const markComplete = async () => {
    if (!activeChapter) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/course/${encodeURIComponent(activeChapter.id)}/complete`, {
        method: 'POST',
      });
      if (res.ok) onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const submitQuiz = async () => {
    if (!activeChapter) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/course/${encodeURIComponent(activeChapter.id)}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      if (res.ok) {
        setQuizResult(await res.json());
        onUpdated();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleModule = (modId: string) => {
    setExpandedModules((prev) => ({ ...prev, [modId]: !prev[modId] }));
  };

  const q = search.trim().toLowerCase();

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      {/* LEFT SYLLABUS SIDEBAR */}
      <aside className="w-full shrink-0 lg:w-80">
        <div className="sticky top-20 rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Award className="h-4 w-4 text-emerald-400" />
              <span>Finance Academy</span>
            </div>
            <span className="font-mono-num text-[11px] font-semibold text-emerald-400">
              {data.completed_count}/{data.total_chapters}
            </span>
          </div>

          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all"
              style={{ width: `${data.completion_pct}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {data.completion_pct}% complete · 6 Modules · Self-paced textbook
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search stocks, futures, greeks, tax..."
              className="w-full rounded-xl border border-white/10 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="mt-4 max-h-[62vh] space-y-2 overflow-y-auto pr-1">
            {data.modules.map((mod) => {
              const matchingChapters = mod.chapters.filter(
                (c) =>
                  !q ||
                  c.title.toLowerCase().includes(q) ||
                  c.summary.toLowerCase().includes(q) ||
                  mod.title.toLowerCase().includes(q)
              );
              if (q && matchingChapters.length === 0) return null;
              const isOpen = q ? true : expandedModules[mod.id] ?? true;

              return (
                <div key={mod.id} className="rounded-xl border border-white/[0.05] bg-zinc-950/50">
                  <button
                    type="button"
                    onClick={() => toggleModule(mod.id)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                  >
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Module {mod.number} · {mod.completed_count}/{mod.total_count}
                      </div>
                      <div className="text-xs font-semibold text-zinc-200">{mod.title}</div>
                    </div>
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="space-y-0.5 border-t border-white/[0.05] p-1.5">
                      {matchingChapters.map((ch) => {
                        const active = ch.id === activeChapter?.id;
                        const done = ch.status === 'completed';
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => setSelectedId(ch.id)}
                            className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                              active
                                ? 'bg-white text-zinc-950 font-semibold'
                                : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                            }`}
                          >
                            <span className="mt-0.5 shrink-0">
                              {done ? (
                                <CheckCircle2
                                  className={`h-3.5 w-3.5 ${active ? 'text-emerald-700' : 'text-emerald-400'}`}
                                />
                              ) : (
                                <span
                                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full font-mono-num text-[10px] ${
                                    active
                                      ? 'bg-zinc-950/15 text-zinc-950'
                                      : 'bg-zinc-800 text-zinc-400'
                                  }`}
                                >
                                  {ch.chapter_number}
                                </span>
                              )}
                            </span>
                            <span className="line-clamp-2 leading-snug">{ch.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* RIGHT LONG-FORM TEXTBOOK READING PANE */}
      {activeChapter && (
        <article className="min-w-0 flex-1 rounded-2xl border border-white/[0.07] bg-[#111114] p-6 sm:p-10">
          <div className="mx-auto max-w-3xl">
            {/* Chapter Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="font-semibold text-sky-400">
                    Module {activeModule?.number}: {activeModule?.title}
                  </span>
                  <span>·</span>
                  <span>Chapter {activeChapter.chapter_number}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {activeChapter.read_time_min} min read
                  </span>
                  <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                    {activeChapter.level}
                  </span>
                </div>
                <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {activeChapter.title}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300">{activeChapter.summary}</p>
              </div>
            </div>

            {/* Chapter Sections */}
            <div className="mt-7 space-y-7">
              {activeChapter.sections.map((sec, sIdx) => (
                <section key={sIdx} className="space-y-3">
                  <h2 className="text-lg font-semibold text-white">{sec.heading}</h2>
                  {sec.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} className="text-[15px] leading-7 text-zinc-300">
                      {p}
                    </p>
                  ))}
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="space-y-2 rounded-xl border border-white/[0.06] bg-zinc-950/60 p-4">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-300">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              {/* Formula Box */}
              {activeChapter.formula_box && (
                <div className="rounded-2xl border border-sky-500/25 bg-sky-950/15 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                    <Calculator className="h-4 w-4" />
                    <span>{activeChapter.formula_box.label}</span>
                  </div>
                  <div className="mt-2.5 rounded-xl bg-zinc-950/90 px-4 py-3 font-mono-num text-xs font-semibold text-sky-200 sm:text-sm">
                    {activeChapter.formula_box.formula}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">
                    <strong className="text-white">Worked Example: </strong>
                    {activeChapter.formula_box.example}
                  </p>
                </div>
              )}

              {/* Indian Market Walkthrough */}
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/15 p-5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  <Lightbulb className="h-4 w-4" />
                  <span>Indian Market Walkthrough (NSE / ₹)</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-zinc-200">
                  {activeChapter.indian_example}
                </p>
              </div>

              {/* Common Beginner Trap */}
              <div className="rounded-2xl border border-rose-500/25 bg-rose-950/15 p-5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Common Beginner Trap to Avoid</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-rose-100/90">
                  {activeChapter.common_trap}
                </p>
              </div>

              {/* Key Takeaways */}
              <div className="rounded-2xl border border-white/[0.07] bg-zinc-950/70 p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Chapter Takeaways
                </div>
                <ul className="mt-3 space-y-2">
                  {activeChapter.key_takeaways.map((t, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-zinc-200">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Knowledge Check Quiz */}
              {activeChapter.quiz.length > 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <BookOpen className="h-4 w-4 text-violet-400" />
                      <span>Chapter Self-Check</span>
                    </div>
                    {activeChapter.status === 'completed' && (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                        Completed ✓ ({activeChapter.quiz_score}%)
                      </span>
                    )}
                  </div>

                  <div className="mt-4 space-y-4">
                    {activeChapter.quiz.map((qq, qIdx) => (
                      <div key={qIdx} className="space-y-2">
                        <div className="text-xs font-semibold text-zinc-100">
                          {qIdx + 1}. {qq.question}
                        </div>
                        <div className="space-y-1.5">
                          {qq.options.map((opt, oIdx) => (
                            <label
                              key={oIdx}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors ${
                                answers[qIdx] === oIdx
                                  ? 'border-sky-500 bg-sky-500/15 text-white'
                                  : 'border-white/[0.07] bg-[#111114] text-zinc-300 hover:border-white/20'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`ch-q-${qIdx}`}
                                checked={answers[qIdx] === oIdx}
                                onChange={() => {
                                  const next = [...answers];
                                  next[qIdx] = oIdx;
                                  setAnswers(next);
                                }}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                        {quizResult?.feedback[qIdx] && (
                          <div
                            className={`rounded-lg p-2.5 text-xs ${
                              quizResult.feedback[qIdx].is_correct
                                ? 'bg-emerald-950/40 text-emerald-300'
                                : 'bg-rose-950/40 text-rose-300'
                            }`}
                          >
                            {quizResult.feedback[qIdx].is_correct ? 'Correct! ' : 'Not quite: '}
                            {quizResult.feedback[qIdx].explanation}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={markComplete}
                      disabled={busy}
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white"
                    >
                      Mark Chapter Read
                    </button>

                    <div className="flex items-center gap-3">
                      {quizResult && (
                        <span className="text-xs font-semibold text-emerald-400">
                          Score: {quizResult.correct}/{quizResult.total} ({quizResult.score_pct}%)
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={submitQuiz}
                        disabled={busy || answers.some((a) => a === -1)}
                        className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-40"
                      >
                        Check Answers
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Prev / Next Navigation Footer */}
              <div className="flex items-center justify-between border-t border-white/[0.07] pt-5">
                {prevChapter ? (
                  <button
                    type="button"
                    onClick={() => setSelectedId(prevChapter.id)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-2.5 text-left text-xs hover:border-white/25"
                  >
                    <ArrowLeft className="h-4 w-4 text-zinc-400" />
                    <div>
                      <div className="text-[10px] text-zinc-500">Previous</div>
                      <div className="font-semibold text-white">{prevChapter.title}</div>
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {nextChapter && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(nextChapter.id)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-2.5 text-right text-xs hover:border-white/25"
                  >
                    <div>
                      <div className="text-[10px] text-zinc-500">Next Chapter</div>
                      <div className="font-semibold text-white">{nextChapter.title}</div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-zinc-400" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
