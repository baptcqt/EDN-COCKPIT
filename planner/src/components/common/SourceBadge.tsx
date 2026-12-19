// Petite marque discrète de l'origine d'un événement importé (iCloud, Google…).
import { Cloud, CalendarDays, Lock } from 'lucide-react';
import type { TaskItem } from '@/types';

const LABEL = { icloud: 'iCloud', google: 'Google', other: 'Calendrier' } as const;

export function SourceBadge({ task, withLabel = false, size = 11 }: { task: TaskItem; withLabel?: boolean; size?: number }) {
  const provider = task.provider ?? 'other';
  const Icon = provider === 'icloud' ? Cloud : CalendarDays;
  return (
    <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-secondary)' }} title={`Importé de ${LABEL[provider]}, lecture seule`}>
      <Icon size={size} strokeWidth={2.2} />
      {withLabel && <span className="text-[11px]">{LABEL[provider]}</span>}
      {withLabel && <Lock size={size - 2} strokeWidth={2.2} />}
    </span>
  );
}

export const sourceLabel = (task: TaskItem) => LABEL[task.provider ?? 'other'];
