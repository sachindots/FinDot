import { useState } from 'react';
import { LogIn, Sparkles, UserPlus, X } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import type { AuthUser } from '../types';

interface Props {
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

export function AuthModal({ onClose, onSuccess }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [broker, setBroker] = useState('Zerodha Kite');
  const [loadStarter, setLoadStarter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : {
              email,
              name,
              password,
              broker_name: broker,
              experience_level: 'beginner',
              load_starter: loadStarter,
            };
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || 'Authentication failed');
        return;
      }
      setAuthToken(data.token);
      onSuccess(data.user);
      onClose();
    } catch {
      setError('Network error while authenticating');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/auth/demo-login', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || 'Demo login failed');
        return;
      }
      setAuthToken(data.token);
      onSuccess(data.user);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#111114] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            {mode === 'register' ? 'Create Your Investor Account' : 'Sign In to Your Portfolio'}
          </h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-xs text-zinc-400">
          Each account has its own isolated portfolio, watchlist, AI settings, and learning progress.
        </p>

        <button
          type="button"
          onClick={handleDemoLogin}
          disabled={busy}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
        >
          <Sparkles className="h-4 w-4" />
          <span>1-Click Beginner Starter Demo (₹5L Sample Portfolio)</span>
        </button>

        <div className="my-4 flex items-center gap-2 text-[11px] text-zinc-500">
          <div className="h-px flex-1 bg-zinc-800" />
          <span>OR CONTINUE WITH EMAIL</span>
          <div className="h-px flex-1 bg-zinc-800" />
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-zinc-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold ${
              mode === 'register' ? 'bg-sky-500 text-slate-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Sign Up</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold ${
              mode === 'login' ? 'bg-sky-500 text-slate-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Login</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Your Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs text-zinc-400">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-400">Password</label>
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 4 characters"
              className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Primary Broker</label>
                <select
                  value={broker}
                  onChange={(e) => setBroker(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                >
                  <option>Zerodha Kite</option>
                  <option>Groww</option>
                  <option>Upstox</option>
                  <option>Angel One</option>
                  <option>IIFL Capital</option>
                  <option>Other / Learning Only</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={loadStarter}
                  onChange={(e) => setLoadStarter(e.target.checked)}
                  className="rounded border-slate-600 bg-zinc-950"
                />
                <span>Start with ₹5L sample NSE portfolio (you can replace it anytime)</span>
              </label>
            </>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-sky-500 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {busy ? 'Please wait...' : mode === 'register' ? 'Create Account' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
