import { useState } from 'react';
import { HelpCircle } from 'lucide-react';

const GLOSSARY: Record<string, { title: string; body: string }> = {
  alpha: {
    title: 'Alpha (Extra Return vs NIFTY 50)',
    body: 'Measures whether your stock selection beat the NIFTY 50 benchmark after adjusting for market risk (Beta). Positive Alpha means your picks outperformed.',
  },
  sharpe: {
    title: 'Sharpe & Sortino Ratio',
    body: 'Measures return earned per unit of risk above a 6.5% risk-free T-Bill. Above 1.0 is solid; Sortino focuses specifically on downside swings.',
  },
  beta: {
    title: 'Portfolio Beta',
    body: 'Shows sensitivity to NIFTY 50 swings. Beta 1.0 moves with NIFTY; below 1.0 is calmer; above 1.2 swings harder than the index.',
  },
  var: {
    title: '95% Value at Risk (VaR)',
    body: 'Estimates the worst rupee drop you can expect on 19 out of 20 normal trading days (tail events can exceed it).',
  },
  volatility: {
    title: 'Annualized Volatility',
    body: 'Measures how wildly daily prices bounce over a year. Lower volatility means a smoother compounding ride.',
  },
  drawdown: {
    title: 'Max Drawdown',
    body: 'Largest peak-to-trough drop in the past year. Remember: a -50% fall requires +100% gain just to break even.',
  },
  disposition: {
    title: 'Disposition Effect',
    body: 'Behavioral trap of selling winning stocks too quickly while holding losing stocks far longer hoping they bounce back.',
  },
  stcg: {
    title: 'STCG vs LTCG (India)',
    body: 'In India, listed equity gains held <12 months are Short-Term (20% tax); >=12 months are Long-Term (12.5% above ₹1.25L exemption).',
  },
};

export function GlossaryTooltip({ term }: { term: keyof typeof GLOSSARY }) {
  const [open, setOpen] = useState(false);
  const entry = GLOSSARY[term];
  if (!entry) return null;

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        aria-label={`Explain ${entry.title}`}
        className="ml-1 text-zinc-500 hover:text-sky-400"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute left-0 top-6 z-40 w-64 rounded-lg border border-white/10 bg-[#111114] p-3 text-left text-[11px] leading-relaxed text-zinc-200 shadow-2xl">
          <div className="font-semibold text-sky-300">{entry.title}</div>
          <p className="mt-1 text-zinc-300">{entry.body}</p>
        </div>
      )}
    </span>
  );
}
