// Créneau libre entre deux tâches dans la timeline (style Structured)
import { motion } from 'framer-motion';
import { Plus, Clock } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { FreeTimeSlot } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { formatDuration } from '@/lib/dateUtils';

interface FreeTimeGapProps {
  slot: FreeTimeSlot;
  density: 'complete' | 'simplified' | 'minimal';
  /** Créneau qui commence maintenant (juste sous la barre de l'heure actuelle) */
  current?: boolean;
}

export function FreeTimeGap({ slot, density, current = false }: FreeTimeGapProps) {
  const { openCreateModal, selectedDate, settings } = useAppStore(
    useShallow(state => ({
      openCreateModal: state.openCreateModal,
      selectedDate: state.selectedDate,
      settings: state.settings,
    }))
  );

  // Minimaliste : pas de temps libre affiché
  if (density === 'minimal') return null;

  const handleAddTask = () => {
    openCreateModal({
      date: selectedDate,
      startTime: slot.startTime,
      durationMinutes: Math.min(slot.durationMinutes, 60),
    });
  };

  const durationLabel = formatDuration(slot.durationMinutes);

  // Complet et simplifié : une fine ligne cliquable
  {
    return (
      <div className="relative z-[1] flex items-center gap-2 px-2 py-0.5" data-tl-start={slot.startMinutes} data-tl-end={slot.endMinutes} data-tl-kind="free">
        <div className="w-[38px] flex-shrink-0 text-right">
          {/* Heure de début en vue complète (sauf créneau en cours : l'heure actuelle l'affiche) */}
          {density === 'complete' && !current && (
            <span data-tl-label className="text-[11px] tabular-nums opacity-60" style={{ color: 'var(--text-secondary)' }}>
              {slot.startTime}
            </span>
          )}
        </div>
        {/* Place du rail (dessiné une seule fois par la timeline) */}
        <div className="h-8 w-9 flex-shrink-0" />
        <button
          type="button"
          onClick={handleAddTask}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg py-1.5 pl-1 text-xs"
          aria-label={`Ajouter une tâche dans ce créneau de ${durationLabel}`}
        >
          <Clock size={12} style={{ color: 'var(--text-secondary)' }} />
          <span style={{ color: 'var(--text-secondary)' }}>{current ? 'Il te reste ' : ''}</span>
          <span className="font-semibold" style={{ color: settings.accentColor }}>{durationLabel}</span>
          <span style={{ color: 'var(--text-secondary)' }}>de libre</span>
          <span
            className="ml-1 flex h-5 w-5 items-center justify-center rounded-full"
            style={{ backgroundColor: `${settings.accentColor}30` }}
          >
            <Plus size={12} color={settings.accentColor} strokeWidth={3} />
          </span>
        </button>
      </div>
    );
  }
}
