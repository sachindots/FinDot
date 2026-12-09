import { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Calendar,
  Check,
  ExternalLink,
  Save,
  TrendingDown,
  TrendingUp,
  X,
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
import type { Holding, StockExplore } from '../types';
import { formatINR, formatPct, formatSignedINR, pnlColor, triageBadgeClass } from '../utils';

interface Props {
  symbol: string | null;
  holding?: Holding | null;
  scale: number;
  onClose: () => void;
  onUpdated: () => void;
}

export function StockDrawer({ symbol, holding, scale, onClose, onUpdated }: Props) {
  const [explore, setExplore] = useState<StockExplore | null>(null);
  const [loading, setLoading] = useState(false);

  const [purchaseDate, setPurchaseDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const [watchNote, setWatchNote] = useState('');
  const [watchAdded, setWatchAdded] = useState(false);

  useEffect(() => {
    if (!symbol) return;
    setExplore(null);
    setLoading(true);
    setSavedFlag(false);
    setWatchAdded(false);
    setPurchaseDate(holding?.purchase_date || '');
    setNotes(holding?.notes || '');

    apiFetch(`/api/market/explore/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((d: StockExplore) => setExplore(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [symbol, holding]);

  if (!symbol) return null;

  const saveHoldingNotes = async () => {
    if (!holding) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/holdings/${encodeURIComponent(holding.instrument)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchase_date: purchaseDate.trim() || null,
          notes: notes.trim(),
        }),
      });
      if (res.ok) {
        setSavedFlag(true);
        onUpdated();
      }
    } finally {
      setSaving(false);
    }
  };

  const addWatchlist = async () => {
    await apiFetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol,
        added_price: explore?.ltp || holding?.ltp || null,
        thesis_note: watchNote.trim(),
      }),
    });
    setWatchAdded(true);
    setWatchNote('');
  };

  const ltp = explore?.ltp ?? holding?.ltp ?? 0;
  const dayChg = explore?.day_change_pct ?? holding?.day_chg_pct ?? 0;
  const w52Low = explore?.week52_low ?? holding?.week52_low ?? null;
  const w52High = explore?.week52_high ?? holding?.week52_high ?? null;
  const rangePct =
    w52Low !== null && w52High !== null && w52High > w52Low
      ? Math.max(0, Math.min(100, ((ltp - w52Low) / (w52High - w52Low)) * 100))
      : 50;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-white/[0.08] bg-[#0c0c0f] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-6 py-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800/90 font-mono-num text-sm font-bold text-zinc-100 ring-1 ring-white/10">
              {symbol.slice(0, 3)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-white">{symbol}</h2>
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                  {explore?.sector || holding?.sector || 'NSE Equity'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                {explore?.company_name || holding?.company_name || `${symbol} · NSE`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="font-mono-num text-xl font-bold text-white">
                {formatINR(ltp, 2)}
              </div>
              <div className={`inline-flex items-center gap-1 font-mono-num text-xs font-semibold ${pnlColor(dayChg)}`}>
                {dayChg >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                <span>{formatPct(dayChg)} today</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Your Position Summary (if held) */}
          {holding && (
            <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Your Position
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${triageBadgeClass(
                    holding.triage_status
                  )}`}
                >
                  {holding.triage_status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-zinc-500">Quantity · Avg</div>
                  <div className="mt-0.5 font-mono-num text-sm font-semibold text-white">
                    {holding.qty} · {formatINR(holding.avg_price, 1)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500">Live Value</div>
                  <div className="mt-0.5 font-mono-num text-sm font-semibold text-white">
                    {formatINR(holding.current_value * scale)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500">Net P&amp;L</div>
                  <div className={`mt-0.5 font-mono-num text-sm font-semibold ${pnlColor(holding.net_pnl)}`}>
                    {formatSignedINR(holding.net_pnl * scale)} ({formatPct(holding.net_chg_pct)})
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-zinc-500">Portfolio Weight</div>
                  <div className="mt-0.5 font-mono-num text-sm font-semibold text-sky-400">
                    {holding.weight_pct.toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 52-Week Range Slider */}
          {w52Low !== null && w52High !== null && (
            <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">52-Week Range Position</span>
                <span className="font-mono-num text-zinc-300">
                  {explore?.drawdown_from_52w_pct !== undefined && explore?.drawdown_from_52w_pct !== null
                    ? `${explore.drawdown_from_52w_pct.toFixed(1)}% off 52W high`
                    : holding?.drawdown_from_52w_pct !== null && holding?.drawdown_from_52w_pct !== undefined
                    ? `${holding.drawdown_from_52w_pct.toFixed(1)}% off 52W high`
                    : ''}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <span className="font-mono-num text-[11px] text-zinc-400">{formatINR(w52Low, 0)}</span>
                <div className="relative h-2 flex-1 rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400"
                    style={{ width: `${rangePct}%` }}
                  />
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-zinc-950 shadow"
                    style={{ left: `${rangePct}%` }}
                  />
                </div>
                <span className="font-mono-num text-[11px] text-zinc-400">{formatINR(w52High, 0)}</span>
              </div>
            </div>
          )}

          {/* 90-Day Price Chart & Technicals */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-white">90-Day Price Trend (NSE)</span>
              <a
                href={`https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(symbol)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline"
              >
                <span>NSE Quote</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {loading ? (
              <div className="flex h-44 items-center justify-center text-xs text-zinc-500">
                Loading 90-day NSE history &amp; indicators...
              </div>
            ) : explore?.history && explore.history.length > 0 ? (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={explore.history}>
                    <defs>
                      <linearGradient id="drawerGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5)} minTickGap={25} stroke="#71717a" fontSize={10} />
                    <YAxis domain={['auto', 'auto']} stroke="#71717a" fontSize={10} width={52} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                      formatter={(v: unknown) => [formatINR(Number(v), 2), 'Close']}
                    />
                    <Area type="monotone" dataKey="close" stroke="#10b981" strokeWidth={2} fill="url(#drawerGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-zinc-500">
                Historical bars unavailable for this symbol right now.
              </div>
            )}

            {explore?.found && (
              <>
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                  <div className="rounded-xl bg-zinc-900/80 p-2.5">
                    <div className="text-[10px] text-zinc-500">50-DMA / 200-DMA</div>
                    <div className="mt-0.5 font-mono-num font-semibold text-zinc-100">
                      {explore.sma50 ? formatINR(explore.sma50, 0) : '—'} /{' '}
                      {explore.sma200 ? formatINR(explore.sma200, 0) : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-zinc-900/80 p-2.5">
                    <div className="text-[10px] text-zinc-500">RSI (14)</div>
                    <div className="mt-0.5 font-mono-num font-semibold text-zinc-100">
                      {explore.rsi14 ?? '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-zinc-900/80 p-2.5">
                    <div className="text-[10px] text-zinc-500">Ann. Volatility</div>
                    <div className="mt-0.5 font-mono-num font-semibold text-amber-300">
                      {explore.ann_volatility_pct ? `${explore.ann_volatility_pct.toFixed(1)}%` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-zinc-900/80 p-2.5">
                    <div className="text-[10px] text-zinc-500">P/E Ratio</div>
                    <div className="mt-0.5 font-mono-num font-semibold text-zinc-100">
                      {explore.pe_ratio ? explore.pe_ratio.toFixed(1) : '—'}
                    </div>
                  </div>
                </div>

                {explore.plain_english_summary && (
                  <p className="mt-3 rounded-xl border border-sky-500/20 bg-sky-950/20 p-3 text-xs leading-relaxed text-zinc-200">
                    {explore.plain_english_summary}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Edit Purchase Date / Notes (if held) OR Add to Watchlist */}
          {holding ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Calendar className="h-3.5 w-3.5 text-sky-400" />
                <span>Purchase Date &amp; Thesis Notes</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-500">Buy Date</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-zinc-500">Thesis / Review Note</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Why do you hold this? Target exit / review rule..."
                    className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                {savedFlag ? (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    Saved to portfolio
                  </span>
                ) : (
                  <span className="text-[11px] text-zinc-500">Preserved across CSV re-imports</span>
                )}
                <button
                  type="button"
                  onClick={saveHoldingNotes}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.07] bg-[#111114] p-4 space-y-3">
              <div className="text-xs font-semibold text-white">Save to Learning Watchlist</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={watchNote}
                  onChange={(e) => setWatchNote(e.target.value)}
                  placeholder={`Note why you are watching ${symbol}...`}
                  className="flex-1 rounded-lg border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addWatchlist}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>{watchAdded ? 'Added ✓' : 'Watch'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
