import { useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Sparkles, Upload, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { ImportPreview } from '../types';

interface Props {
  onClose: () => void;
  onUploaded: () => void;
}

const BROKER_OPTIONS = [
  { id: 'auto', label: 'Auto-Detect Broker' },
  { id: 'zerodha', label: 'Zerodha Kite' },
  { id: 'groww', label: 'Groww' },
  { id: 'upstox', label: 'Upstox' },
  { id: 'angelone', label: 'Angel One' },
  { id: 'iifl', label: 'IIFL Capital' },
  { id: 'generic', label: 'Generic / Custom CSV' },
];

export function UploadModal({ onClose, onUploaded }: Props) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [brokerHint, setBrokerHint] = useState('auto');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [holdingsStatus, setHoldingsStatus] = useState<string | null>(null);
  const [realizedStatus, setRealizedStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFileSelect = async (file: File) => {
    setSelectedFile(file);
    setBusy(true);
    setErrorMsg(null);
    setHoldingsStatus(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/import/preview', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail || 'Could not preview file');
        return;
      }
      setPreview(data);
      setColumnMap(data.suggested_map || {});
      if (brokerHint === 'auto' && data.detected_broker) {
        setBrokerHint(data.detected_broker);
      }
    } catch {
      setErrorMsg('Network error previewing file');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitHoldings = async () => {
    if (!selectedFile) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('broker_hint', brokerHint);
      fd.append('column_map', JSON.stringify(columnMap));
      const res = await apiFetch('/api/import/commit', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail || 'Import failed');
        return;
      }
      setHoldingsStatus(
        `Imported ${data.imported_holdings} holdings (${data.broker}) & refreshed live NSE quotes!`
      );
      onUploaded();
    } catch {
      setErrorMsg('Network error importing holdings');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadStarter = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/import/starter', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail || 'Failed to seed starter portfolio');
        return;
      }
      setHoldingsStatus(`Loaded ₹5L Starter Portfolio (${data.holdings} NSE stocks + ${data.realized_trades} sample trades).`);
      onUploaded();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadRealized = async (file: File) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/upload/realized', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail || 'Realized upload failed');
        return;
      }
      setRealizedStatus(`Imported ${data.trades_count} realized trade lots`);
      onUploaded();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/10 bg-[#111114] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-semibold text-white">Multi-Broker Portfolio Importer</h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1.5 text-xs text-zinc-400">
          Import holdings CSV/Excel from Zerodha Kite, Groww, Upstox, Angel One, IIFL Capital, or any generic CSV. Your saved purchase dates &amp; thesis notes stay preserved.
        </p>

        <div className="mt-4 space-y-4">
          {/* Step 1: Holdings Import */}
          <div className="rounded-lg border border-white/[0.07] bg-zinc-950/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-white">1. Import Holdings (CSV or Excel)</div>
              <button
                type="button"
                onClick={handleLoadStarter}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Load ₹5L Starter Portfolio</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={brokerHint}
                onChange={(e) => setBrokerHint(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#111114] px-3 py-2 text-xs text-white"
              >
                {BROKER_OPTIONS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>

              <label className="cursor-pointer rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400">
                {busy ? 'Working...' : selectedFile ? selectedFile.name : 'Choose Holdings File'}
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelect(f);
                  }}
                />
              </label>
            </div>

            {preview && (
              <div className="space-y-3 border-t border-white/[0.07] pt-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sky-300">
                    Detected format: <strong className="uppercase">{preview.detected_broker}</strong> ·{' '}
                    {preview.total_rows} rows matched
                  </span>
                </div>

                {/* Essential column mappers for custom/generic CSV */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { key: 'instrument', label: 'Stock / Symbol *' },
                    { key: 'qty', label: 'Quantity *' },
                    { key: 'avg_price', label: 'Avg Buy Price' },
                    { key: 'ltp', label: 'LTP / Price' },
                  ].map((field) => (
                    <div key={field.key}>
                      <label className="mb-1 block text-[10px] text-zinc-400">{field.label}</label>
                      <select
                        value={columnMap[field.key] || ''}
                        onChange={(e) =>
                          setColumnMap((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        className="w-full rounded border border-white/10 bg-[#111114] px-2 py-1 text-[11px] text-white"
                      >
                        <option value="">-- Skip --</option>
                        {preview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {preview.preview_rows.length > 0 && (
                  <div className="max-h-36 overflow-auto rounded border border-white/[0.07]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#111114] text-zinc-400">
                        <tr>
                          <th className="px-2 py-1">Symbol</th>
                          <th className="px-2 py-1 text-right">Qty</th>
                          <th className="px-2 py-1 text-right">Avg Price</th>
                          <th className="px-2 py-1 text-right">Invested</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {preview.preview_rows.map((r, i) => (
                          <tr key={i}>
                            <td className="px-2 py-1 font-medium text-white">{String(r.symbol)}</td>
                            <td className="px-2 py-1 text-right text-zinc-300">{String(r.qty)}</td>
                            <td className="px-2 py-1 text-right text-zinc-300">{String(r.avg_price)}</td>
                            <td className="px-2 py-1 text-right text-zinc-300">{String(r.invested_value)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCommitHoldings}
                  disabled={busy}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  Confirm &amp; Import Holdings
                </button>
              </div>
            )}

            {holdingsStatus && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{holdingsStatus}</span>
              </div>
            )}
          </div>

          {/* Step 2: Realized P&L Excel (IIFL) */}
          <div className="rounded-lg border border-white/[0.07] bg-zinc-950/70 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                  <span>2. Realized P&amp;L Workbook (Optional, IIFL Excel)</span>
                </div>
                <div className="text-xs text-zinc-400">
                  Unlocks Trade Forensics, Disposition Bias, and STCG/LTCG Tax Analytics
                </div>
              </div>
              <label className="cursor-pointer rounded-lg border border-white/10 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700">
                {busy ? 'Working...' : 'Choose XLSX'}
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadRealized(f);
                  }}
                />
              </label>
            </div>
            {realizedStatus && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{realizedStatus}</span>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-lg border border-white/10 px-4 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
