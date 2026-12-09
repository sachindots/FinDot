import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Compass,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  LogOut,
  Menu,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react';
import { IS_STATIC_DEMO, apiFetch, clearAuthToken, getAuthToken } from './api';
import type {
  AuthUser,
  BehavioralForensics,
  CoursePayload,
  DailyBrief,
  Holding,
  LaggardsData,
  PortfolioSummary,
  QuantOverview,
  RealizedData,
} from './types';
import { formatPct, pnlColor } from './utils';
import { AnalyticsLabTab, type LabSubTab } from './components/AnalyticsLabTab';
import { AuthModal } from './components/AuthModal';
import { BriefTab } from './components/BriefTab';
import { CourseTab } from './components/CourseTab';
import { LivePortfolioTab } from './components/LivePortfolioTab';
import { MarketPulseTab } from './components/MarketPulseTab';
import { SettingsModal } from './components/SettingsModal';
import { StockDrawer } from './components/StockDrawer';
import { UploadModal } from './components/UploadModal';

type NavSection = 'portfolio' | 'brief' | 'course' | 'pulse' | 'lab';

export default function App() {
  const [nav, setNav] = useState<NavSection>('portfolio');
  const [labSubTab, setLabSubTab] = useState<LabSubTab>('quant');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getAuthToken()));

  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [laggards, setLaggards] = useState<LaggardsData | null>(null);
  const [realized, setRealized] = useState<RealizedData | null>(null);
  const [quant, setQuant] = useState<QuantOverview | null>(null);
  const [forensics, setForensics] = useState<BehavioralForensics | null>(null);
  const [brief, setBrief] = useState<DailyBrief | null>(null);
  const [course, setCourse] = useState<CoursePayload | null>(null);

  const [targetChapterId, setTargetChapterId] = useState<string | null>(null);
  const [drawerSymbol, setDrawerSymbol] = useState<string | null>(null);
  const [quickTicker, setQuickTicker] = useState('');

  const [demoMode, setDemoMode] = useState(false);
  const [autoLive, setAutoLive] = useState(!IS_STATIC_DEMO);
  const [countdown, setCountdown] = useState(60);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      setError(null);
      const [meRes, sRes, hRes, lRes, rRes, qRes, fRes, bRes, cRes] = await Promise.all([
        apiFetch('/api/auth/me'),
        apiFetch('/api/portfolio/summary'),
        apiFetch('/api/holdings'),
        apiFetch('/api/laggards'),
        apiFetch('/api/realized'),
        apiFetch('/api/analytics/quant'),
        apiFetch('/api/analytics/behavior'),
        apiFetch('/api/brief/today'),
        apiFetch('/api/course'),
      ]);
      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user || null);
      }
      if (!sRes.ok || !hRes.ok || !lRes.ok || !rRes.ok) {
        throw new Error('Failed to load portfolio data from API');
      }
      const [sData, hData, lData, rData, qData, fData, bData, cData] = await Promise.all([
        sRes.json(),
        hRes.json(),
        lRes.json(),
        rRes.json(),
        qRes.ok ? qRes.json() : null,
        fRes.ok ? fRes.json() : null,
        bRes.ok ? bRes.json() : null,
        cRes.ok ? cRes.json() : null,
      ]);
      setSummary(sData);
      setHoldings(hData.items || []);
      setLaggards(lData);
      setRealized(rData);
      setQuant(qData);
      setForensics(fData);
      setBrief(bData);
      setCourse(cData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach backend API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRefreshLive = useCallback(async () => {
    setRefreshing(true);
    try {
      await apiFetch('/api/refresh', { method: 'POST' });
      await loadAll();
      setCountdown(60);
    } finally {
      setRefreshing(false);
    }
  }, [loadAll]);

  // Live 60s auto-refresh loop when enabled
  useEffect(() => {
    if (!autoLive || IS_STATIC_DEMO) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          handleRefreshLive();
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [autoLive, handleRefreshLive]);

  const handleOpenLesson = useCallback((lessonOrChapterId: string) => {
    setTargetChapterId(lessonOrChapterId);
    setNav('course');
    setMobileNavOpen(false);
  }, []);

  const handleLogout = () => {
    clearAuthToken();
    setHasToken(false);
    loadAll();
  };

  const scale = useMemo(() => {
    if (!demoMode || !summary?.kpis.total_invested) return 1;
    return 1_000_000 / summary.kpis.total_invested;
  }, [demoMode, summary]);

  const scaledSummary = useMemo(() => {
    if (!summary || scale === 1) return summary;
    const k = summary.kpis;
    return {
      ...summary,
      kpis: {
        ...k,
        total_invested: k.total_invested * scale,
        total_current_value: k.total_current_value * scale,
        unrealized_pnl: k.unrealized_pnl * scale,
        day_pnl: k.day_pnl * scale,
        since_snapshot_delta: k.since_snapshot_delta * scale,
        realized_pnl: k.realized_pnl * scale,
        realized_st_pnl: k.realized_st_pnl * scale,
        realized_lt_pnl: k.realized_lt_pnl * scale,
        total_charges: k.total_charges * scale,
        combined_all_time_pnl: k.combined_all_time_pnl * scale,
      },
      sectors: summary.sectors.map((s) => ({
        ...s,
        invested: s.invested * scale,
        current_value: s.current_value * scale,
        net_pnl: s.net_pnl * scale,
      })),
      top_winners: summary.top_winners.map((h) => ({
        ...h,
        qty: Math.max(1, Math.round(h.qty * scale)),
        invested_value: h.invested_value * scale,
        current_value: h.current_value * scale,
        net_pnl: h.net_pnl * scale,
      })),
      top_losers: summary.top_losers.map((h) => ({
        ...h,
        qty: Math.max(1, Math.round(h.qty * scale)),
        invested_value: h.invested_value * scale,
        current_value: h.current_value * scale,
        net_pnl: h.net_pnl * scale,
      })),
    };
  }, [summary, scale]);

  const scaledHoldings = useMemo(() => {
    if (scale === 1) return holdings;
    return holdings.map((h) => ({
      ...h,
      qty: Math.max(1, Math.round(h.qty * scale)),
      invested_value: h.invested_value * scale,
      current_value: h.current_value * scale,
      net_pnl: h.net_pnl * scale,
      day_pnl: h.day_pnl * scale,
    }));
  }, [holdings, scale]);

  const scaledLaggards = useMemo(() => {
    if (!laggards || scale === 1) return laggards;
    const scaleList = (arr: Holding[]) =>
      arr.map((h) => ({
        ...h,
        invested_value: h.invested_value * scale,
        current_value: h.current_value * scale,
        net_pnl: h.net_pnl * scale,
      }));
    return {
      ...laggards,
      summary: {
        ...laggards.summary,
        total_loser_drag: laggards.summary.total_loser_drag * scale,
        total_winner_gain: laggards.summary.total_winner_gain * scale,
      },
      critical: scaleList(laggards.critical),
      review: scaleList(laggards.review),
      deep_drawdown: scaleList(laggards.deep_drawdown),
      concentration_heavy: scaleList(laggards.concentration_heavy),
      tiny_tail: scaleList(laggards.tiny_tail),
    };
  }, [laggards, scale]);

  const scaledRealized = useMemo(() => {
    if (!realized || scale === 1) return realized;
    return {
      ...realized,
      summary: {
        ...realized.summary,
        total_pl: realized.summary.total_pl * scale,
        st_pl: realized.summary.st_pl * scale,
        lt_pl: realized.summary.lt_pl * scale,
        total_charges: realized.summary.total_charges * scale,
      },
      charges: realized.charges.map((c) => ({ ...c, amount: c.amount * scale })),
      yearly: realized.yearly.map((y) => ({
        ...y,
        total_pl: y.total_pl * scale,
        st_pl: y.st_pl * scale,
        lt_pl: y.lt_pl * scale,
      })),
      top_winners: realized.top_winners.map((w) => ({ ...w, total_pl: w.total_pl * scale })),
      top_losers: realized.top_losers.map((l) => ({ ...l, total_pl: l.total_pl * scale })),
      trades: realized.trades.map((t) => ({
        ...t,
        buy_value: t.buy_value * scale,
        sell_value: t.sell_value * scale,
        total_pl: t.total_pl * scale,
      })),
    };
  }, [realized, scale]);

  const drawerHolding = useMemo(
    () =>
      drawerSymbol
        ? scaledHoldings.find((h) => h.symbol.toUpperCase() === drawerSymbol.toUpperCase()) || null
        : null,
    [drawerSymbol, scaledHoldings]
  );

  const navItems: {
    id: NavSection;
    label: string;
    icon: typeof Activity;
    badge?: string;
  }[] = [
    {
      id: 'portfolio',
      label: 'Live Portfolio',
      icon: Activity,
      badge: holdings.length ? `${holdings.length}` : undefined,
    },
    {
      id: 'brief',
      label: 'Daily Brief',
      icon: Sparkles,
      badge: brief?.unread_insights_count ? `${brief.unread_insights_count}` : undefined,
    },
    {
      id: 'course',
      label: 'Finance Academy',
      icon: BookOpen,
      badge: course ? `${course.completed_count}/${course.total_chapters}` : '18',
    },
    { id: 'pulse', label: 'Market & Explorer', icon: Compass },
    { id: 'lab', label: 'Analytics Lab', icon: FlaskConical },
  ];

  const sectionTitles: Record<NavSection, string> = {
    portfolio: 'Live Portfolio',
    brief: 'Daily Market & Portfolio Brief',
    course: 'Finance Academy — Self-Study Course',
    pulse: 'Indian Market Pulse & Stock Explorer',
    lab: 'Quantitative & Behavioral Analytics Lab',
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0c0c0f] p-4">
      <div>
        {/* Brand */}
        <div className="flex items-center justify-between px-2 py-1.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">FinDot</div>
              <div className="text-[10px] font-medium text-zinc-500">NSE Live &amp; Academy</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1 text-zinc-400 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Navigation */}
        <nav className="mt-6 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNav(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                      active ? 'bg-zinc-950/15 text-zinc-950' : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Data & Tools */}
        <div className="mt-6 border-t border-white/[0.06] pt-4">
          <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Workspace Tools
          </div>
          <div className="mt-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setShowUpload(true);
                setMobileNavOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import Broker CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowSettings(true);
                setMobileNavOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-white"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>AI &amp; IIFL XTS Settings</span>
            </button>
            <a
              href="/api/export/powerbi.csv"
              download="ssfa_portfolio_powerbi.csv"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Power BI CSV</span>
            </a>
          </div>
        </div>
      </div>

      {/* Bottom Controls & Account */}
      <div className="space-y-3 border-t border-white/[0.06] pt-4">
        <button
          type="button"
          onClick={() => setDemoMode(!demoMode)}
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
            demoMode
              ? 'border-violet-500/40 bg-violet-500/15 text-violet-200'
              : 'border-white/[0.07] bg-zinc-900/70 text-zinc-400 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2">
            {demoMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>Privacy Demo (₹10L)</span>
          </span>
          <span className="text-[10px] font-semibold uppercase">{demoMode ? 'ON' : 'OFF'}</span>
        </button>

        {hasToken && user ? (
          <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-zinc-900/80 px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{user.name}</div>
              <div className="truncate text-[10px] text-zinc-500">{user.broker_name}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setShowAuth(true);
              setMobileNavOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <span className="flex items-center gap-2">
              <User className="h-3.5 w-3.5 text-sky-400" />
              <span>{user?.name || 'Local Investor'}</span>
            </span>
            <span className="text-[10px] text-sky-400">Switch / Demo</span>
          </button>
        )}

        <p className="px-1 text-[10px] leading-relaxed text-zinc-600">
          Educational analytics only — not SEBI-registered investment advice.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#09090b] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/[0.07] lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 border-r border-white/[0.08] bg-[#0c0c0f]">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Slim Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#09090b]/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="hidden text-sm font-semibold text-white sm:block">
              {sectionTitles[nav]}
            </h1>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2.5">
            {/* Quick Stock Inspector Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = quickTicker.trim().toUpperCase();
                if (clean) {
                  setDrawerSymbol(clean);
                  setQuickTicker('');
                }
              }}
              className="relative w-44 sm:w-56"
            >
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={quickTicker}
                onChange={(e) => setQuickTicker(e.target.value)}
                placeholder="Inspect NSE ticker + Enter"
                className="w-full rounded-xl border border-white/10 bg-zinc-900/90 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
              />
            </form>

            {summary?.benchmark && (
              <div className="hidden items-center gap-2 rounded-xl border border-white/[0.07] bg-[#111114] px-3 py-1.5 text-xs md:flex">
                <span className="text-[11px] text-zinc-500">NIFTY 50</span>
                <span className="font-mono-num font-semibold text-white">
                  {summary.benchmark.ltp.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                <span className={`font-mono-num text-[11px] font-semibold ${pnlColor(summary.benchmark.day_change_pct)}`}>
                  {formatPct(summary.benchmark.day_change_pct)}
                </span>
              </div>
            )}

            {IS_STATIC_DEMO ? (
              <span className="hidden items-center gap-1 rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-300 sm:inline-flex">
                Demo Showcase
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setAutoLive(!autoLive)}
                title="Toggle 60s Live Auto-Refresh"
                className={`hidden items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono-num text-[11px] sm:inline-flex ${
                  autoLive
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/10 bg-zinc-900 text-zinc-400'
                }`}
              >
                <Radio className="h-3 w-3" />
                <span>{autoLive ? `${countdown}s` : 'Paused'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRefreshLive}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {loading ? (
            <div className="flex h-72 items-center justify-center text-sm text-zinc-400">
              Loading live NSE portfolio &amp; Finance Academy...
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-6 text-sm text-rose-300">
              {error}
            </div>
          ) : (
            <>
              {nav === 'portfolio' && scaledSummary && (
                <LivePortfolioTab
                  summary={scaledSummary}
                  holdings={scaledHoldings}
                  quant={quant}
                  autoLive={autoLive}
                  countdown={countdown}
                  refreshing={refreshing}
                  onToggleAutoLive={() => setAutoLive(!autoLive)}
                  onRefreshLive={handleRefreshLive}
                  onInspectStock={(sym) => setDrawerSymbol(sym)}
                  onOpenUpload={() => setShowUpload(true)}
                  onOpenLesson={handleOpenLesson}
                  onOpenTriage={() => {
                    setLabSubTab('triage');
                    setNav('lab');
                  }}
                />
              )}

              {nav === 'brief' && brief && (
                <BriefTab
                  brief={brief}
                  scale={scale}
                  onOpenLesson={handleOpenLesson}
                  onOpenUpload={() => setShowUpload(true)}
                  onNavigateTab={(t) => {
                    if (t === 'pulse') setNav('pulse');
                  }}
                  onRefreshBrief={loadAll}
                />
              )}

              {nav === 'course' && course && (
                <CourseTab
                  data={course}
                  initialChapterId={targetChapterId}
                  onClearInitialChapter={() => setTargetChapterId(null)}
                  onUpdated={loadAll}
                />
              )}

              {nav === 'pulse' && <MarketPulseTab />}

              {nav === 'lab' && (
                <AnalyticsLabTab
                  activeSubTab={labSubTab}
                  onChangeSubTab={setLabSubTab}
                  quant={quant}
                  forensics={forensics}
                  holdings={holdings}
                  laggards={scaledLaggards}
                  realized={scaledRealized}
                  scale={scale}
                  onOpenLesson={handleOpenLesson}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Slide-over Stock Inspector Drawer */}
      <StockDrawer
        symbol={drawerSymbol}
        holding={drawerHolding}
        scale={scale}
        onClose={() => setDrawerSymbol(null)}
        onUpdated={loadAll}
      />

      {showUpload && (
        <UploadModal onClose={() => setShowUpload(false)} onUploaded={loadAll} />
      )}
      {showAuth && (
        <AuthModal
          onClose={() => setShowAuth(false)}
          onSuccess={() => {
            setHasToken(true);
            loadAll();
          }}
        />
      )}
      {showSettings && (
        <SettingsModal onClose={() => setShowSettings(false)} onSaved={loadAll} />
      )}
    </div>
  );
}
