// Moniteur d'énergie – jauge discrète en haut de l'agenda
import { Zap } from 'lucide-react';
import type { TaskItem } from '@/types';

interface EnergyMonitorProps {
  tasks: TaskItem[];
  budget: number;
  accentColor: string;
}

export function EnergyMonitor({ tasks, budget, accentColor }: EnergyMonitorProps) {
  const totalEnergy = Math.max(
    0,
    tasks.reduce((sum, task) => {
      if (task.energyLevel === -1) return sum - 1;
      return sum + (task.energyLevel ?? 0);
    }, 0)
  );

  const percentage = Math.min(100, Math.round((totalEnergy / Math.max(1, budget)) * 100));
  const isOverBudget = totalEnergy > budget;

  const barColor = isOverBudget
    ? '#F27979'
    : percentage > 80
    ? '#F5B731'
    : accentColor;

  return (
    <div className="flex items-center gap-2 px-4 pb-2">
      <Zap size={12} color={barColor} />

      <div
        className="flex flex-1 items-center h-1.5 rounded-full overflow-hidden"
        style={{ backgroundColor: 'var(--bg-secondary)' }}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${percentage}%`,
            backgroundColor: barColor,
          }}
        />
      </div>

      <span
        className="text-[11px] font-medium tabular-nums"
        style={{ color: isOverBudget ? '#F27979' : 'var(--text-secondary)' }}
      >
        {totalEnergy} / {budget} pts
      </span>
    </div>
  );
}
