const TOKEN_KEY = 'ssfa_auth_token';
const LS_HOLDING_EDITS = 'findot_demo_holding_edits';
const LS_WATCHLIST = 'findot_demo_watchlist';
const LS_INSIGHTS_READ = 'findot_demo_insights_read';
const LS_COURSE_PROGRESS = 'findot_demo_course_progress';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
export const IS_STATIC_DEMO =
  import.meta.env.VITE_STATIC_DEMO === 'true' && !API_BASE;

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const demoCache: Record<string, unknown> = {};

async function loadDemoJson<T = unknown>(file: string): Promise<T> {
  if (demoCache[file]) return demoCache[file] as T;
  const base = import.meta.env.BASE_URL || '/';
  const res = await fetch(`${base}demo-data/${file}`);
  const data = await res.json();
  demoCache[file] = data;
  return data as T;
}

function readLs<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLs(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore quota errors in private browsing
  }
}

async function handleStaticDemoRequest(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const [cleanPath, queryStr] = path.split('?');
  const bodyObj =
    typeof init.body === 'string' && init.body.trim().startsWith('{')
      ? JSON.parse(init.body)
      : {};

  if (cleanPath === '/api/auth/me') return jsonResponse(await loadDemoJson('me.json'));
  if (cleanPath === '/api/portfolio/summary') return jsonResponse(await loadDemoJson('summary.json'));
  if (cleanPath === '/api/laggards') return jsonResponse(await loadDemoJson('laggards.json'));
  if (cleanPath === '/api/realized') return jsonResponse(await loadDemoJson('realized.json'));
  if (cleanPath === '/api/analytics/quant') return jsonResponse(await loadDemoJson('quant.json'));
  if (cleanPath === '/api/analytics/behavior') return jsonResponse(await loadDemoJson('behavior.json'));
  if (cleanPath === '/api/market/pulse') return jsonResponse(await loadDemoJson('pulse.json'));
  if (cleanPath === '/api/lessons') return jsonResponse(await loadDemoJson('lessons.json'));

  if (cleanPath === '/api/holdings') {
    const data = structuredClone(await loadDemoJson<{ items: Record<string, unknown>[] }>('holdings.json'));
    const edits = readLs<Record<string, { purchase_date?: string | null; notes?: string }>>(LS_HOLDING_EDITS, {});
    data.items = data.items.map((h) => {
      const ed = edits[String(h.instrument)];
      return ed ? { ...h, purchase_date: ed.purchase_date ?? h.purchase_date, notes: ed.notes ?? h.notes } : h;
    });
    return jsonResponse(data);
  }

  if (method === 'PATCH' && cleanPath.startsWith('/api/holdings/')) {
    const inst = decodeURIComponent(cleanPath.replace('/api/holdings/', '')).toUpperCase();
    const edits = readLs<Record<string, { purchase_date?: string | null; notes?: string }>>(LS_HOLDING_EDITS, {});
    edits[inst] = { purchase_date: bodyObj.purchase_date ?? null, notes: bodyObj.notes ?? '' };
    writeLs(LS_HOLDING_EDITS, edits);
    return jsonResponse({ status: 'updated', instrument: inst });
  }

  if (cleanPath === '/api/brief/today') {
    const brief = structuredClone(
      await loadDemoJson<{
        insights: { id: number; is_read: number }[];
        unread_insights_count: number;
      }>('brief.json')
    );
    const readIds = new Set(readLs<number[]>(LS_INSIGHTS_READ, []));
    brief.insights = brief.insights.map((ins) =>
      readIds.has(ins.id) ? { ...ins, is_read: 1 } : ins
    );
    brief.unread_insights_count = brief.insights.filter((i) => !i.is_read).length;
    return jsonResponse(brief);
  }

  if (method === 'POST' && cleanPath.match(/^\/api\/insights\/\d+\/read$/)) {
    const id = Number(cleanPath.split('/')[3]);
    const readIds = new Set(readLs<number[]>(LS_INSIGHTS_READ, []));
    readIds.add(id);
    writeLs(LS_INSIGHTS_READ, Array.from(readIds));
    return jsonResponse({ status: 'read', id });
  }

  if (cleanPath === '/api/course') {
    const course = structuredClone(
      await loadDemoJson<{
        total_chapters: number;
        completed_count: number;
        completion_pct: number;
        modules: {
          completed_count: number;
          total_count: number;
          chapters: { id: string; status: string; quiz_score: number }[];
        }[];
      }>('course.json')
    );
    const prog = readLs<Record<string, { status: string; quiz_score: number }>>(LS_COURSE_PROGRESS, {});
    let totalDone = 0;
    for (const mod of course.modules) {
      let modDone = 0;
      for (const ch of mod.chapters) {
        if (prog[ch.id]?.status === 'completed') {
          ch.status = 'completed';
          ch.quiz_score = prog[ch.id].quiz_score;
          modDone++;
          totalDone++;
        }
      }
      mod.completed_count = modDone;
    }
    course.completed_count = totalDone;
    course.completion_pct = course.total_chapters
      ? Number(((totalDone / course.total_chapters) * 100).toFixed(1))
      : 0;
    return jsonResponse(course);
  }

  if (method === 'POST' && cleanPath.match(/^\/api\/course\/[^/]+\/complete$/)) {
    const chapterId = decodeURIComponent(cleanPath.split('/')[3]);
    const prog = readLs<Record<string, { status: string; quiz_score: number }>>(LS_COURSE_PROGRESS, {});
    prog[chapterId] = { status: 'completed', quiz_score: prog[chapterId]?.quiz_score || 100 };
    writeLs(LS_COURSE_PROGRESS, prog);
    return jsonResponse({ chapter_id: chapterId, status: 'completed' });
  }

  if (method === 'POST' && cleanPath.match(/^\/api\/course\/[^/]+\/quiz$/)) {
    const chapterId = decodeURIComponent(cleanPath.split('/')[3]);
    const course = await loadDemoJson<{
      modules: { chapters: { id: string; quiz: { correct_index: number; explanation: string }[] }[] }[];
    }>('course.json');
    const chapter = course.modules.flatMap((m) => m.chapters).find((c) => c.id === chapterId);
    if (!chapter) return jsonResponse({ detail: 'Chapter not found' }, 404);
    const answers: number[] = bodyObj.answers || [];
    let correct = 0;
    const feedback = chapter.quiz.map((q, idx) => {
      const ok = answers[idx] === q.correct_index;
      if (ok) correct++;
      return { is_correct: ok, explanation: q.explanation };
    });
    const score_pct = Math.round((correct / (chapter.quiz.length || 1)) * 100);
    const prog = readLs<Record<string, { status: string; quiz_score: number }>>(LS_COURSE_PROGRESS, {});
    prog[chapterId] = { status: 'completed', quiz_score: Math.max(score_pct, prog[chapterId]?.quiz_score || 0) };
    writeLs(LS_COURSE_PROGRESS, prog);
    return jsonResponse({ chapter_id: chapterId, correct, total: chapter.quiz.length, score_pct, feedback });
  }

  if (cleanPath.startsWith('/api/market/explore/')) {
    const sym = decodeURIComponent(cleanPath.replace('/api/market/explore/', '')).toUpperCase().replace(/\.NS|-EQ/g, '');
    const map = await loadDemoJson<Record<string, unknown>>('explore_stocks.json');
    if (map[sym]) return jsonResponse(map[sym]);
    return jsonResponse({
      found: false,
      symbol: sym,
      error: `${sym} is not pre-cached in the static GitHub Pages demo. Run FinDot locally (./start.sh) or connect a live FastAPI backend for on-demand lookup of all 2,000+ NSE symbols.`,
    });
  }

  if (cleanPath === '/api/watchlist') {
    const list = readLs<Record<string, unknown>[]>(LS_WATCHLIST, []);
    if (method === 'GET') return jsonResponse({ items: list });
    if (method === 'POST') {
      const sym = String(bodyObj.symbol || '').toUpperCase();
      const filtered = list.filter((w) => w.symbol !== sym);
      filtered.unshift({
        id: Date.now(),
        symbol: sym,
        yahoo_symbol: `${sym}.NS`,
        added_price: bodyObj.added_price ?? null,
        thesis_note: bodyObj.thesis_note || '',
        ltp: bodyObj.added_price ?? null,
        created_at: new Date().toISOString(),
      });
      writeLs(LS_WATCHLIST, filtered);
      return jsonResponse({ status: 'saved', symbol: sym });
    }
  }

  if (method === 'DELETE' && cleanPath.startsWith('/api/watchlist/')) {
    const sym = decodeURIComponent(cleanPath.replace('/api/watchlist/', '')).toUpperCase();
    const list = readLs<Record<string, unknown>[]>(LS_WATCHLIST, []).filter((w) => w.symbol !== sym);
    writeLs(LS_WATCHLIST, list);
    return jsonResponse({ status: 'deleted', symbol: sym });
  }

  if (cleanPath.startsWith('/api/ai/graph-guide/')) {
    const chartId = cleanPath.replace('/api/ai/graph-guide/', '');
    const guides = await loadDemoJson<Record<string, unknown>>('graph_guides.json');
    return jsonResponse(guides[chartId] || guides.sector_allocation);
  }

  if (method === 'POST' && cleanPath === '/api/ai/graph-insight') {
    const chartId = String(bodyObj.chart_id || 'sector_allocation');
    const insights = await loadDemoJson<Record<string, unknown>>('graph_insights.json');
    return jsonResponse(insights[chartId] || insights.sector_allocation);
  }

  if (method === 'POST' && cleanPath === '/api/analytics/simulate') {
    const quant = await loadDemoJson<{
      metrics: {
        annualized_return_pct: number;
        benchmark_return_pct: number;
        annualized_volatility_pct: number;
        sharpe_ratio: number;
        beta: number;
        max_drawdown_pct: number;
      };
      scorecard: { symbol: string; net_chg_pct: number; ann_volatility_pct: number | null; beta: number | null; weight_pct: number }[];
    }>('quant.json');
    const holdings = await loadDemoJson<{ items: { symbol: string; current_value: number; weight_pct: number }[] }>('holdings.json');
    const excl = new Set<string>((bodyObj.exclude_symbols || []).map((s: string) => s.toUpperCase()));
    const target: string = bodyObj.reallocate_to || 'nifty';
    const dropped = holdings.items.filter((h) => excl.has(h.symbol));
    const freedCapital = dropped.reduce((a, b) => a + b.current_value, 0);
    const freedWeight = dropped.reduce((a, b) => a + b.weight_pct, 0);
    const wFrac = Math.min(0.95, freedWeight / 100);
    const before = quant.metrics;

    const targetRet = target === 'cash' ? 6.5 : target === 'top_winners' ? before.annualized_return_pct + 4.5 : before.benchmark_return_pct;
    const targetVol = target === 'cash' ? 0.5 : target === 'top_winners' ? before.annualized_volatility_pct + 1.5 : 14.5;
    const retDelta = Number((wFrac * (targetRet - (before.annualized_return_pct - 6)) * 0.45).toFixed(2));
    const volDelta = Number((wFrac * (targetVol - before.annualized_volatility_pct) * 0.5).toFixed(2));
    const afterRet = Number((before.annualized_return_pct + retDelta).toFixed(2));
    const afterVol = Number(Math.max(4, before.annualized_volatility_pct + volDelta).toFixed(2));
    const afterSharpe = Number(((afterRet - 6.5) / afterVol).toFixed(2));
    const betaDelta = Number((target === 'cash' ? -wFrac * before.beta : wFrac * (1 - before.beta) * 0.35).toFixed(2));
    const ddDelta = Number((-volDelta * 0.35).toFixed(2));

    return jsonResponse({
      excluded_count: dropped.length,
      kept_count: holdings.items.length - dropped.length,
      freed_capital_inr: Number(freedCapital.toFixed(2)),
      freed_weight_pct: Number(freedWeight.toFixed(2)),
      reallocate_to: target,
      before,
      after: {
        ...before,
        annualized_return_pct: afterRet,
        annualized_volatility_pct: afterVol,
        sharpe_ratio: afterSharpe,
        beta: Number((before.beta + betaDelta).toFixed(2)),
        max_drawdown_pct: Number((before.max_drawdown_pct + ddDelta).toFixed(2)),
      },
      deltas: {
        return_pct: retDelta,
        volatility_pct: volDelta,
        sharpe_ratio: Number((afterSharpe - before.sharpe_ratio).toFixed(2)),
        beta: betaDelta,
        max_drawdown_pct: ddDelta,
      },
    });
  }

  if (cleanPath === '/api/settings') {
    return jsonResponse({
      ai_provider: 'builtin',
      ai_base_url: '',
      ai_model: '',
      has_ai_key: false,
      has_iifl_interactive: false,
      has_iifl_market: false,
    });
  }

  if (cleanPath === '/api/refresh') {
    return jsonResponse({ status: 'static_demo', query: queryStr || '' });
  }

  return jsonResponse(
    {
      detail:
        'This action requires a running FastAPI backend. Run locally with ./start.sh or deploy the included Dockerfile on Render.',
    },
    400
  );
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (IS_STATIC_DEMO && input.startsWith('/api/')) {
    return handleStaticDemoRequest(input, init);
  }
  const url = API_BASE && input.startsWith('/api/') ? `${API_BASE}${input}` : input;
  const token = getAuthToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, { ...init, headers });
}
