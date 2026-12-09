import { useMemo, useState } from 'react';
import { ArrowUpDown, Pencil, Search, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Holding } from '../types';
import { formatINR, formatPct, formatSignedINR, pnlColor, triageBadgeClass } from '../utils';

interface Props {
  holdings: Holding[];
  onUpdated: () => void;
}

type SortKey =
  | 'symbol'
  | 'invested_value'
  | 'current_value'
  | 'net_pnl'
  | 'net_chg_pct'
  | 'day_chg_pct'
  | 'weight_pct'
  | 'drawdown_from_52w_pct';

export function HoldingsTab({ holdings, onUpdated }: Props) {
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [triageFilter, setTriageFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('net_pnl');
  const [sortAsc, setSortAsc] = useState(false);

  const [editing, setEditing] = useState<Holding | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const sectors = useMemo(
    () => Array.from(new Set(holdings.map((h) => h.sector))).sort(),
    [holdings]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return holdings
      .filter((h) => {
        if (sectorFilter !== 'ALL' && h.sector !== sectorFilter) return false;
        if (triageFilter !== 'ALL' && h.triage_status !== triageFilter) return false;
        if (
          q &&
          !h.symbol.toLowerCase().includes(q) &&
          !h.company_name.toLowerCase().includes(q) &&
          !h.sector.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = a[sortKey] ?? -999999;
        const bv = b[sortKey] ?? -999999;
        if (typeof av === 'string' && typeof bv === 'string') {
          return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        }
        return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
      });
  }, [holdings, search, sectorFilter, triageFilter, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const openEdit = (h: Holding) => {
    setEditing(h);
    setEditDate(h.purchase_date || '');
    setEditNotes(h.notes || '');
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/holdings/${encodeURIComponent(editing.instrument)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchase_date: editDate.trim() || null,
          notes: editNotes.trim(),
        }),
      });
      if (res.ok) {
        setEditing(null);
        onUpdated();
      }
    } finally {
      setSaving(false);
    }
  };

  const SortHeader = ({ label, k }: { label: string; k: SortKey }) => (
    <button
      onClick={() => toggleSort(k)}
      className="inline-flex items-center gap-1 hover:text-white"
    >
      <span>{label}</span>
      <ArrowUpDown className={`h-3 w-3 ${sortKey === k ? 'text-sky-400' : 'text-slate-600'}`} />
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search symbol, company, or sector..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="ALL">All Sectors ({sectors.length})</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={triageFilter}
          onChange={(e) => setTriageFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="ALL">All Signals</option>
          <option value="Critical Laggard">Critical Laggard</option>
          <option value="Review / Laggard">Review / Laggard</option>
          <option value="Watch">Watch</option>
          <option value="Strong Winner">Strong Winner</option>
          <option value="Core Holding">Core Holding</option>
          <option value="Healthy">Healthy</option>
        </select>

        <span className="text-xs text-slate-400">
          Showing {filtered.length} of {holdings.length}
        </span>
      </div>

      {/* Holdings Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="px-4 py-3 font-medium">
                  <SortHeader label="Stock" k="symbol" />
                </th>
                <th className="px-3 py-3 text-right font-medium">Qty / Avg</th>
                <th className="px-3 py-3 text-right font-medium">
                  <SortHeader label="Live LTP / Day" k="day_chg_pct" />
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <SortHeader label="Invested" k="invested_value" />
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <SortHeader label="Live Value" k="current_value" />
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <SortHeader label="Net P&L" k="net_pnl" />
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <SortHeader label="Weight" k="weight_pct" />
                </th>
                <th className="px-3 py-3 text-right font-medium">
                  <SortHeader label="vs 52W High" k="drawdown_from_52w_pct" />
                </th>
                <th className="px-3 py-3 font-medium">Signal</th>
                <th className="px-3 py-3 text-right font-medium">Date / Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((h) => (
                <tr key={h.instrument} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-white">{h.symbol}</div>
                    <div className="max-w-[180px] truncate text-[11px] text-slate-400">
                      {h.sector}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="text-slate-200">{h.qty}</div>
                    <div className="text-[11px] text-slate-500">{formatINR(h.avg_price, 2)}</div>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="font-medium text-white">{formatINR(h.ltp, 2)}</div>
                    <div className={`text-[11px] ${pnlColor(h.day_chg_pct)}`}>
                      {formatPct(h.day_chg_pct)}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right text-slate-300">
                    {formatINR(h.invested_value)}
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-white">
                    {formatINR(h.current_value)}
                  </td>
                  <td className={`px-3 py-3 text-right font-medium ${pnlColor(h.net_pnl)}`}>
                    <div>{formatSignedINR(h.net_pnl)}</div>
                    <div className="text-[11px] opacity-85">{formatPct(h.net_chg_pct)}</div>
                  </td>
                  <td className="px-3 py-3 text-right text-slate-300">
                    {h.weight_pct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div
                      className={
                        (h.drawdown_from_52w_pct ?? 0) <= -20
                          ? 'font-medium text-rose-400'
                          : 'text-slate-300'
                      }
                    >
                      {formatPct(h.drawdown_from_52w_pct, false)}
                    </div>
                    {h.week52_high && (
                      <div className="text-[10px] text-slate-500">
                        H: {formatINR(h.week52_high, 0)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      title={h.triage_reason}
                      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${triageBadgeClass(
                        h.triage_status
                      )}`}
                    >
                      {h.triage_status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <button
                      onClick={() => openEdit(h)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2 py-1 text-[11px] text-slate-300 hover:border-sky-500 hover:text-white"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{h.purchase_date || 'Add'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Purchase Date & Notes Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                Edit {editing.symbol} ({editing.instrument})
              </h3>
              <button onClick={() => setEditing(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Purchase Date (optional)
                </label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Thesis / Action Notes
                </label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g., Hold for earnings, exit on bounce, tax-loss harvest candidate..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={saveEdit}
                disabled={saving}
                className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
