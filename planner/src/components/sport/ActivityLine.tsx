// Ligne compacte d'une activité (calendrier de la flamme)
import { Check } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { formatMinutes, workoutStats, type HevyWorkout } from '@/sport/hevy';
import { inferType } from '@/sport/plan';
import { sportMeta } from '@/sport/icons';

const GREEN = '#30D158';

export function ActivityLine({ w, checked, onToggle, pending }: { w: HevyWorkout; checked?: boolean; onToggle?: () => void; pending?: boolean }) {
  const meta = sportMeta(inferType(w));
  const Tag = onToggle ? 'button' : 'div';
  return (
    <Tag {...(onToggle ? { type: 'button' as const, onClick: onToggle } : {})}
      className="flex w-full items-center gap-3 rounded-2xl p-3 text-left" style={{ backgroundColor: 'var(--bg-secondary)' }}>
      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${GREEN}2E` }}>
        <meta.Icon size={18} color={GREEN} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{w.title || meta.title}</p>
        <p className="truncate text-xs first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>
          {format(parseISO(w.start_time), 'EEE d MMM · HH:mm', { locale: fr })} · {formatMinutes(workoutStats(w).minutes)}
          {' · '}{w.manual ? 'ajoutée à la main' : w.garmin ? 'Garmin' : 'Hevy'}{pending ? ' · en attente' : ''}
        </p>
      </div>
      {checked !== undefined && (
        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: checked ? GREEN : 'transparent', boxShadow: checked ? 'none' : 'inset 0 0 0 2px var(--text-secondary)' }}>
          {checked && <Check size={15} strokeWidth={3.5} color="#FFFFFF" />}
        </span>
      )}
    </Tag>
  );
}

