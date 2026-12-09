export function formatINR(value: number, decimals = 0): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${value < 0 ? '-' : ''}₹${formatted}`;
}

export function formatSignedINR(value: number, decimals = 0): string {
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${formatINR(value, decimals)}`;
}

export function formatPct(value: number | null | undefined, signed = true): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const prefix = signed && value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}%`;
}

export function pnlColor(value: number): string {
  if (value > 0) return 'text-emerald-400';
  if (value < 0) return 'text-rose-400';
  return 'text-slate-400';
}

export function triageBadgeClass(status: string): string {
  switch (status) {
    case 'Critical Laggard':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'Review / Laggard':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'Watch':
      return 'bg-yellow-500/10 text-yellow-200 border-yellow-500/20';
    case 'Strong Winner':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'Core Holding':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    default:
      return 'bg-slate-700/50 text-slate-300 border-slate-600/50';
  }
}
