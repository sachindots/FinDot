import { useEffect, useState } from 'react';
import { Award, BookOpen, CheckCircle2, Clock, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { LessonItem, LessonsPayload } from '../types';

interface Props {
  data: LessonsPayload;
  initialLessonId?: string | null;
  onClearInitialLesson?: () => void;
  onUpdated: () => void;
}

export function LearnTab({
  data,
  initialLessonId,
  onClearInitialLesson,
  onUpdated,
}: Props) {
  const [trackFilter, setTrackFilter] = useState<string>('ALL');
  const [activeLesson, setActiveLesson] = useState<LessonItem | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [quizResult, setQuizResult] = useState<{
    correct: number;
    total: number;
    score_pct: number;
    feedback: { question: string; is_correct: boolean; explanation: string }[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialLessonId) {
      const found = data.lessons.find((l) => l.id === initialLessonId);
      if (found) {
        setActiveLesson(found);
        setAnswers(new Array(found.quiz.length).fill(-1));
        setQuizResult(null);
      }
      onClearInitialLesson?.();
    }
  }, [initialLessonId, data.lessons, onClearInitialLesson]);

  const openLesson = (lesson: LessonItem) => {
    setActiveLesson(lesson);
    setAnswers(new Array(lesson.quiz.length).fill(-1));
    setQuizResult(null);
  };

  const submitQuiz = async () => {
    if (!activeLesson) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/lessons/${encodeURIComponent(activeLesson.id)}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      if (res.ok) {
        setQuizResult(await res.json());
        onUpdated();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const tracks = [
    { id: 'ALL', label: 'All Tracks' },
    { id: 'market_basics', label: 'Market Foundations' },
    { id: 'portfolio_construction', label: 'Portfolio Construction' },
    { id: 'reading_trends', label: 'Reading Trends' },
    { id: 'psychology_taxes', label: 'Psychology & Taxes' },
  ];

  const filtered = data.lessons.filter(
    (l) => trackFilter === 'ALL' || l.track === trackFilter
  );

  return (
    <div className="space-y-6">
      {/* Progress Header */}
      <div className="rounded-xl border border-slate-800 bg-gradient-to-r from-slate-900 to-violet-950/30 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Award className="h-5 w-5 text-violet-400" />
              <span>Personalized Investing Curriculum (Indian Markets)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Lessons marked <strong className="text-amber-300">Recommended</strong> were unlocked directly by patterns found in your portfolio.
            </p>
          </div>
          <div className="min-w-[200px]">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Completed</span>
              <span className="font-semibold">
                {data.completed_count} / {data.total_lessons} ({data.completion_pct}%)
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400"
                style={{ width: `${data.completion_pct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {tracks.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTrackFilter(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                trackFilter === t.id
                  ? 'bg-violet-500 text-white'
                  : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lessons Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((lesson) => (
          <div
            key={lesson.id}
            onClick={() => openLesson(lesson)}
            className={`cursor-pointer rounded-xl border p-4 transition-all hover:border-sky-500/60 ${
              lesson.recommended && lesson.status !== 'completed'
                ? 'border-amber-500/35 bg-amber-950/10'
                : 'border-slate-800 bg-slate-900/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-slate-300">
                {lesson.track_label}
              </span>
              <div className="flex items-center gap-1.5">
                {lesson.recommended && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">
                    <Sparkles className="h-2.5 w-2.5" />
                    Recommended
                  </span>
                )}
                {lesson.status === 'completed' && (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    Done ({lesson.quiz_score}%)
                  </span>
                )}
              </div>
            </div>

            <h3 className="mt-2.5 text-sm font-semibold text-white">{lesson.title}</h3>
            <p className="mt-1 text-xs text-slate-400">{lesson.summary}</p>

            {lesson.recommendation_reason && (
              <div className="mt-2.5 rounded-md bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-amber-200/90">
                Trigger: {lesson.recommendation_reason}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {lesson.read_time_min} min · {lesson.difficulty}
              </span>
              <span className="font-semibold text-sky-400">Read &amp; Quiz &rarr;</span>
            </div>
          </div>
        ))}
      </div>

      {/* Lesson Reader & Quiz Modal */}
      {activeLesson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-violet-300">
                  {activeLesson.track_label} · {activeLesson.read_time_min} min
                </span>
                <h2 className="mt-2 text-lg font-bold text-white">{activeLesson.title}</h2>
              </div>
              <button onClick={() => setActiveLesson(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-200">
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-4">
                <div className="font-semibold text-sky-300">Core Concept</div>
                <p className="mt-1.5 text-slate-300">{activeLesson.core_concept}</p>
              </div>

              <div className="rounded-lg border border-sky-500/25 bg-sky-950/20 p-4">
                <div className="font-semibold text-sky-300">Indian Market Example</div>
                <p className="mt-1.5 text-slate-300">{activeLesson.indian_example}</p>
              </div>

              <div>
                <div className="mb-2 font-semibold text-emerald-300">Actionable Checklist</div>
                <ul className="space-y-1.5">
                  {activeLesson.checklist.map((c, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-slate-300">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Quick 2-Question Quiz */}
              <div className="border-t border-slate-800 pt-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                  <BookOpen className="h-4 w-4 text-violet-400" />
                  <span>Quick Knowledge Check</span>
                </div>

                <div className="space-y-4">
                  {activeLesson.quiz.map((q, qIdx) => (
                    <div key={qIdx} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                      <div className="font-medium text-white">
                        {qIdx + 1}. {q.question}
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {q.options.map((opt, oIdx) => (
                          <label
                            key={oIdx}
                            className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                              answers[qIdx] === oIdx
                                ? 'border-sky-500 bg-sky-500/15 text-white'
                                : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`q-${qIdx}`}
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
                          className={`mt-2 rounded p-2 text-[11px] ${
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

                <div className="mt-4 flex items-center justify-between">
                  {quizResult ? (
                    <div className="text-sm font-semibold text-emerald-400">
                      Score: {quizResult.correct}/{quizResult.total} ({quizResult.score_pct}%) — Lesson Saved!
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">Complete quiz to mark lesson done</span>
                  )}
                  <button
                    type="button"
                    onClick={submitQuiz}
                    disabled={submitting || answers.some((a) => a === -1)}
                    className="rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50"
                  >
                    {submitting ? 'Checking...' : 'Submit Quiz'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
