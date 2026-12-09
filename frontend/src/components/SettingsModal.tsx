import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Link2, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { UserSettings } from '../types';

interface Props {
  onClose: () => void;
  onSaved: () => void;
}

const PROVIDER_DEFAULTS: Record<string, { baseUrl: string; model: string; hint: string }> = {
  auto: {
    baseUrl: '',
    model: '',
    hint: 'Uses configured key or env vars (NVIDIA_API_KEY / OPENCODE_API_KEY / GEMINI_API_KEY), falling back cleanly to the built-in smart engine.',
  },
  nvidia_nim: {
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.1-70b-instruct',
    hint: 'Get a free NVIDIA NIM API key from build.nvidia.com.',
  },
  gemini: {
    baseUrl: '',
    model: 'gemini-2.5-flash',
    hint: 'Get a free Gemini API key from Google AI Studio (aistudio.google.com).',
  },
  opencode: {
    baseUrl: 'https://opencode.ai/zen/v1',
    model: 'gpt-4o-mini',
    hint: 'OpenCode / OpenAI-compatible endpoint (also works with Ollama http://localhost:11434/v1).',
  },
  builtin: {
    baseUrl: '',
    model: '',
    hint: 'Zero-key deterministic rule engine generating accurate insights from your exact chart statistics.',
  },
};

export function SettingsModal({ onClose, onSaved }: Props) {
  const [tab, setTab] = useState<'ai' | 'iifl'>('ai');
  const [settings, setSettings] = useState<UserSettings | null>(null);

  const [aiProvider, setAiProvider] = useState('auto');
  const [aiKey, setAiKey] = useState('');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiModel, setAiModel] = useState('');

  const [iInteractiveKey, setIInteractiveKey] = useState('');
  const [iInteractiveSecret, setIInteractiveSecret] = useState('');
  const [iMarketKey, setIMarketKey] = useState('');
  const [iMarketSecret, setIMarketSecret] = useState('');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch('/api/settings')
      .then((r) => r.json())
      .then((d: UserSettings) => {
        setSettings(d);
        setAiProvider(d.ai_provider || 'auto');
        setAiBaseUrl(d.ai_base_url || '');
        setAiModel(d.ai_model || '');
      })
      .catch(() => {});
  }, []);

  const handleProviderChange = (val: string) => {
    setAiProvider(val);
    const preset = PROVIDER_DEFAULTS[val];
    if (preset) {
      if (preset.baseUrl) setAiBaseUrl(preset.baseUrl);
      if (preset.model) setAiModel(preset.model);
    }
  };

  const saveAI = async () => {
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/settings/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ai_provider: aiProvider,
          ai_api_key: aiKey || null,
          ai_base_url: aiBaseUrl || null,
          ai_model: aiModel || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to save AI settings');
      setStatusMsg('AI provider settings saved. Chart insights will use this configuration.');
      setAiKey('');
      onSaved();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const saveIIFL = async () => {
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/settings/iifl', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          iifl_interactive_key: iInteractiveKey || null,
          iifl_interactive_secret: iInteractiveSecret || null,
          iifl_market_key: iMarketKey || null,
          iifl_market_secret: iMarketSecret || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to save IIFL credentials');
      setStatusMsg('IIFL XTS credentials saved securely.');
      setIInteractiveKey('');
      setIInteractiveSecret('');
      setIMarketKey('');
      setIMarketSecret('');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const testIIFL = async () => {
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/iifl/test', { method: 'POST' });
      const data = await res.json();
      setStatusMsg(
        `Interactive: ${data.interactive.message} | Market Data: ${data.market_data.message}`
      );
    } finally {
      setBusy(false);
    }
  };

  const syncIIFL = async () => {
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/iifl/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail || 'IIFL sync failed');
        return;
      }
      setStatusMsg(data.message);
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  const hint = PROVIDER_DEFAULTS[aiProvider]?.hint || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl rounded-xl border border-white/10 bg-[#111114] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Connections &amp; AI Settings</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-zinc-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab('ai');
              setStatusMsg(null);
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 font-semibold ${
              tab === 'ai' ? 'bg-violet-500 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Graph Insights</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('iifl');
              setStatusMsg(null);
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 font-semibold ${
              tab === 'iifl' ? 'bg-sky-500 text-slate-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>IIFL XTS API (Free)</span>
          </button>
        </div>

        {tab === 'ai' ? (
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="mb-1 block text-zinc-400">AI Provider</label>
              <select
                value={aiProvider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              >
                <option value="auto">Auto (Configured Key / Built-in Fallback)</option>
                <option value="nvidia_nim">NVIDIA NIM (Free API Tier)</option>
                <option value="gemini">Google Gemini (Free AI Studio Key)</option>
                <option value="opencode">OpenCode / Custom OpenAI-Compatible / Ollama</option>
                <option value="builtin">Built-in Smart Rule Engine (Zero Key)</option>
              </select>
              <p className="mt-1 text-[11px] text-zinc-400">{hint}</p>
            </div>

            {aiProvider !== 'builtin' && (
              <>
                <div>
                  <label className="mb-1 block text-zinc-400">
                    API Key {settings?.has_ai_key && <span className="text-emerald-400">(Saved ✓)</span>}
                  </label>
                  <input
                    type="password"
                    value={aiKey}
                    onChange={(e) => setAiKey(e.target.value)}
                    placeholder={settings?.has_ai_key ? 'Leave blank to keep existing key' : 'Paste API key...'}
                    className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-zinc-400">Model Name</label>
                    <input
                      type="text"
                      value={aiModel}
                      onChange={(e) => setAiModel(e.target.value)}
                      placeholder="e.g. meta/llama-3.1-70b-instruct"
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  {aiProvider !== 'gemini' && (
                    <div>
                      <label className="mb-1 block text-zinc-400">Base URL</label>
                      <input
                        type="text"
                        value={aiBaseUrl}
                        onChange={(e) => setAiBaseUrl(e.target.value)}
                        placeholder="https://integrate.api.nvidia.com/v1"
                        className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={saveAI}
              disabled={busy}
              className="mt-2 rounded-lg bg-violet-500 px-4 py-2 font-semibold text-white hover:bg-violet-400 disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save AI Configuration'}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3 text-xs">
            <div className="rounded-lg border border-sky-500/25 bg-sky-950/20 p-3 text-zinc-300">
              <div className="flex items-center justify-between font-semibold text-sky-300">
                <span>IIFL Capital XTS Blaze API (₹0 / Free for IIFL Clients)</span>
                <a
                  href="https://ttblaze.iifl.com/dashboard#!/login"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] underline hover:text-white"
                >
                  <span>Developer Portal</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Create an Interactive API app in the IIFL XTS portal and paste your App Key &amp; Secret below to sync your demat holdings directly.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 text-zinc-400">
                  <KeyRound className="h-3 w-3" />
                  <span>Interactive App Key {settings?.has_iifl_interactive && '(Saved ✓)'}</span>
                </label>
                <input
                  type="text"
                  value={iInteractiveKey}
                  onChange={(e) => setIInteractiveKey(e.target.value)}
                  placeholder="Interactive API Key"
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Interactive Secret</label>
                <input
                  type="password"
                  value={iInteractiveSecret}
                  onChange={(e) => setIInteractiveSecret(e.target.value)}
                  placeholder="Interactive Secret Key"
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">
                  Market Data Key (Optional) {settings?.has_iifl_market && '(Saved ✓)'}
                </label>
                <input
                  type="text"
                  value={iMarketKey}
                  onChange={(e) => setIMarketKey(e.target.value)}
                  placeholder="Market Data Key"
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-zinc-400">Market Data Secret (Optional)</label>
                <input
                  type="password"
                  value={iMarketSecret}
                  onChange={(e) => setIMarketSecret(e.target.value)}
                  placeholder="Market Data Secret"
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={saveIIFL}
                disabled={busy}
                className="rounded-lg bg-sky-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-sky-400"
              >
                Save Keys
              </button>
              <button
                type="button"
                onClick={testIIFL}
                disabled={busy}
                className="rounded-lg border border-white/10 bg-zinc-800 px-3.5 py-2 font-medium text-zinc-200 hover:bg-slate-700"
              >
                Test Connection
              </button>
              <button
                type="button"
                onClick={syncIIFL}
                disabled={busy}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                Sync Holdings Now
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
