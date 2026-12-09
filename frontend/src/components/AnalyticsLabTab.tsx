import { AlertTriangle, Brain, FlaskConical, History, Sliders } from 'lucide-react';
import type {
  BehavioralForensics,
  Holding,
  LaggardsData,
  QuantOverview,
  RealizedData,
} from '../types';
import { ForensicsTab } from './ForensicsTab';
import { QuantLabTab } from './QuantLabTab';
import { RealizedTab } from './RealizedTab';
import { SimulatorTab } from './SimulatorTab';
import { TriageTab } from './TriageTab';

export type LabSubTab = 'quant' | 'forensics' | 'simulator' | 'triage' | 'realized';

interface Props {
  activeSubTab: LabSubTab;
  onChangeSubTab: (t: LabSubTab) => void;
  quant: QuantOverview | null;
  forensics: BehavioralForensics | null;
  holdings: Holding[];
  laggards: LaggardsData | null;
  realized: RealizedData | null;
  scale: number;
  onOpenLesson: (lessonId: string) => void;
}

export function AnalyticsLabTab({
  activeSubTab,
  onChangeSubTab,
  quant,
  forensics,
  holdings,
  laggards,
  realized,
  scale,
  onOpenLesson,
}: Props) {
  const subTabs: { id: LabSubTab; label: string; icon: typeof FlaskConical }[] = [
    { id: 'quant', label: 'Quant Risk & Scorecard', icon: FlaskConical },
    { id: 'forensics', label: 'Trade Forensics & Tax', icon: Brain },
    { id: 'simulator', label: 'What-If Simulator', icon: Sliders },
    { id: 'triage', label: 'Laggard Triage', icon: AlertTriangle },
    { id: 'realized', label: 'Realized Ledger', icon: History },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white">Analytics Lab</h2>
          <p className="text-xs text-zinc-400">
            Institutional risk modeling, behavioral trade forensics, and rebalancing simulations — with AI Graph Coach on every chart.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/[0.07] bg-[#111114] p-1">
          {subTabs.map((item) => {
            const Icon = item.icon;
            const active = activeSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeSubTab === 'quant' && quant && (
        <QuantLabTab data={quant} scale={scale} onOpenLesson={onOpenLesson} />
      )}
      {activeSubTab === 'forensics' && forensics && (
        <ForensicsTab data={forensics} scale={scale} onOpenLesson={onOpenLesson} />
      )}
      {activeSubTab === 'simulator' && quant && !quant.empty && (
        <SimulatorTab holdings={holdings} scorecard={quant.scorecard} scale={scale} />
      )}
      {activeSubTab === 'simulator' && (!quant || quant.empty) && (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#111114] p-8 text-center text-sm text-zinc-400">
          Import holdings or load the Starter Portfolio to run What-If Rebalancing simulations.
        </div>
      )}
      {activeSubTab === 'triage' && laggards && <TriageTab data={laggards} />}
      {activeSubTab === 'realized' && realized && (
        <RealizedTab data={realized} onOpenLesson={onOpenLesson} />
      )}
    </div>
  );
}
