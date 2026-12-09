import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Compass,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../api';
import type { MarketPulse, StockExplore, WatchlistItem } from '../types';
import { formatINR, formatPct, pnlColor } from '../utils';

const QUICK_SYMBOLS = ['TCS', 'RELIANCE', 'HDFCBANK', 'INFY', 'TATAMOTORS', 'ITC'];

export function MarketPulseTab() {
  const [pulse, setPulse] = useState<MarketPulse | null>(null);
  const [query, setQuery] = useState('TCS');
  const [stock, setStock] = useState<StockExplore | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [note, setNote] = useState('');
  const [searching, setSearching] = useState(false);
  const [refreshingPulse, setRefreshingPulse] = useState(false);

  const loadPulse = useCallback(async (force = false) => {
    setRefreshingPulse(true);
    try {
      const res = await apiFetch(`/api/market/pulse?refresh=${force}`);
      if (res.ok) setPulse(await res.json());
    } finally {
      setRefreshingPulse(false);
    }
  }, []);

  const loadWatchlist = useCallback(async () => {
    const res = await apiFetch('/api/watchlist');
    if (res.ok) {
      const data = await res.json();
      setWatchlist(data.items || []);
    }
  }, []);

  const exploreSymbol = useCallback(async (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setQuery(clean);
    setSearching(true);
    try {
      const res = await apiFetch(`/api/market/explore/${encodeURIComponent(clean)}`);
      if (res.ok) setStock(await res.json());
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    loadPulse(false);
    loadWatchlist();
    exploreSymbol('TCS');
  }, [loadPulse, loadWatchlist, exploreSymbol]);

  const addToWatchlist = async () => {
    if (!stock?.found) return;
    await apiFetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: stock.symbol,
        added_price: stock.ltp,
        thesis_note: note.trim(),
      }),
    });
    setNote('');
    loadWatchlist();
  };

  const removeFromWatchlist = async (sym: string) => {
    await apiFetch(`/api/watchlist/${encodeURIComponent(sym)}`, { method: 'DELETE' });
    loadWatchlist();
  };

  return (
    <div className="space-y-6">
      {/* Live Indian Indices & Mood */}
      {pulse && (
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Compass className="h-4 w-4 text-sky-400" />
                <span>Indian Market Pulse · {pulse.mood.label}</span>
              </h2>
              <p className="mt-1 text-xs text-zinc-400">{pulse.mood.guidance}</p>
            </div>
            <button
              type="button"
              onClick={() => loadPulse(true)}
              disabled={refreshingPulse}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-sky-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingPulse ? 'animate-spin' : ''}`} />
              <span>Refresh Indices</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {pulse.indices.map((idx) => (
              <div key={idx.symbol} className="rounded-xl border border-white/[0.07] bg-zinc-950/70 p-3.5">
                <div className="text-xs font-semibold text-white">{idx.name}</div>
                <div className="text-[10px] text-zinc-500">{idx.description}</div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-lg font-bold text-white">
                    {idx.ltp.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                  <span className={`text-xs font-semibold ${pnlColor(idx.day_change_pct)}`}>
                    {formatPct(idx.day_change_pct)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stock Explorer + Watchlist */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">NSE Stock Explorer (Plain-English Health Check)</h2>
              <p className="text-xs text-zinc-400">
                Look up any NSE ticker to understand its trend, volatility, and 52-week position before investing via your broker.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              exploreSymbol(query);
            }}
            className="mt-4 flex flex-wrap gap-2"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter NSE symbol (e.g., TCS, INFY, HDFCBANK)..."
                className="w-full rounded-lg border border-white/10 bg-zinc-950 py-2 pl-9 pr-3 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              {searching ? 'Checking...' : 'Analyze Stock'}
            </button>
          </form>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {QUICK_SYMBOLS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => exploreSymbol(s)}
                className="rounded-md border border-white/[0.07] bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-400 hover:border-sky-500/40 hover:text-sky-300"
              >
                {s}
              </button>
            ))}
          </div>

          {stock && (
            <div className="mt-5">
              {!stock.found ? (
                <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-4 text-xs text-rose-300">
                  {stock.error}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-zinc-950/70 p-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold text-white">{stock.symbol}</span>
                        <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                          {stock.sector}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-400">{stock.company_name}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-bold text-white">
                        {formatINR(stock.ltp || 0, 2)}
                      </div>
                      <div className={`text-xs font-semibold ${pnlColor(stock.day_change_pct || 0)}`}>
                        {formatPct(stock.day_change_pct)} today
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-sky-500/20 bg-sky-950/15 p-3.5 text-xs leading-relaxed text-zinc-200">
                    {stock.plain_english_summary}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <div className="rounded-lg border border-white/[0.07] bg-zinc-950/60 p-3">
                      <div className="text-zinc-500">52W Range</div>
                      <div className="mt-1 font-semibold text-white">
                        {stock.week52_low ? formatINR(stock.week52_low, 0) : '—'} –{' '}
                        {stock.week52_high ? formatINR(stock.week52_high, 0) : '—'}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {stock.drawdown_from_52w_pct?.toFixed(1)}% off peak
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.07] bg-zinc-950/60 p-3">
                      <div className="text-zinc-500">Trend Regime</div>
                      <div className="mt-1 font-semibold text-sky-300">{stock.trend_regime}</div>
                    </div>
                    <div className="rounded-lg border border-white/[0.07] bg-zinc-950/60 p-3">
                      <div className="text-zinc-500">RSI (14) / 6M Ret</div>
                      <div className="mt-1 font-semibold text-white">
                        {stock.rsi14 ?? '—'} / {formatPct(stock.ret_6m_pct)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.07] bg-zinc-950/60 p-3">
                      <div className="text-zinc-500">P/E / Volatility</div>
                      <div className="mt-1 font-semibold text-white">
                        {stock.pe_ratio ? stock.pe_ratio.toFixed(1) : '—'} /{' '}
                        {stock.ann_volatility_pct ? `${stock.ann_volatility_pct.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                  </div>

                  {stock.history && stock.history.length > 0 && (
                    <div className="h-48 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={stock.history}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                          <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5)} minTickGap={25} stroke="#64748b" fontSize={10} />
                          <YAxis domain={['auto', 'auto']} stroke="#64748b" fontSize={10} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              borderColor: '#334155',
                              borderRadius: '0.5rem',
                              fontSize: '12px',
                            }}
                            formatter={(v: unknown) => [formatINR(Number(v), 2), 'Close']}
                          />
                          <Area type="monotone" dataKey="close" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.18} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {/* Save to Watchlist */}
                  <div className="flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={`Why are you watching ${stock.symbol}? (optional note)`}
                      className="flex-1 min-w-[200px] rounded-lg border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={addToWatchlist}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>Add to Watchlist</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Watchlist Sidebar */}
        <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5 lg:col-span-4">
          <h2 className="text-base font-semibold text-white">Your Learning Watchlist</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Track stocks before committing capital in your broker app.
          </p>

          <div className="mt-4 space-y-2.5">
            {watchlist.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/[0.07] p-4 text-center text-xs text-zinc-500">
                No stocks on your watchlist yet. Analyze a ticker on the left and save it with your thesis note.
              </div>
            ) : (
              watchlist.map((w) => (
                <div
                  key={w.symbol}
                  className="rounded-lg border border-white/[0.07] bg-zinc-950/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => exploreSymbol(w.symbol)}
                      className="font-semibold text-sky-300 hover:underline"
                    >
                      {w.symbol}
                    </button>
                    <div className="flex items-center gap-2">
                      {w.ltp ? (
                        <span className="font-medium text-white">{formatINR(w.ltp, 2)}</span>
                      ) : (
                        w.added_price && <span className="text-zinc-400">{formatINR(w.added_price, 2)}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeFromWatchlist(w.symbol)}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {w.thesis_note && (
                    <p className="mt-1 text-[11px] text-zinc-400">{w.thesis_note}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
