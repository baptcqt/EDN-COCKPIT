// Carte de tâche interactive dans la timeline (drag vertical + complétion + détail)
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useCallback, useMemo } from 'react';
import { Check, Lock, Repeat } from 'lucide-react';
import { SourceBadge } from '@/components/common/SourceBadge';
import { setOverride } from '@/lib/prefs';
import { isTrainEvent, TRAIN_CONFIRM_HOURS } from '@/lib/reminders';
import type { TaskItem } from '@/types';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { playCompletionSound } from '@/lib/audio';
import { formatDuration, subtaskDoneCount } from '@/lib/dateUtils';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { isEmbedded } from '@/lib/embedded';
import { cardHeight as heightFor, tintedBg } from './timeline';
import { minutesToTime, timeToMinutes } from '@/lib/dateUtils';
import { focusSecondsFor, useFocusTotals } from '@/lib/focusLogs';

/** Couleurs du temps réel (lisibles en thème clair et sombre) */
const FASTER = '#10B981';
const SLOWER = '#E5484D';

interface TaskCardProps {
  task: TaskItem;
  date: string;
  density: 'complete' | 'simplified' | 'minimal';
  onDetailOpen: (task: TaskItem) => void;
  /** Tâche déjà terminée dans le temps (heure de fin passée) : affichée en retrait */
  isPast?: boolean;
  /** Finie en avance : carte réduite jusqu'à cette heure de fin prévue (HH:mm) */
  doneEarlyPlannedEnd?: string;
  /** Remplace « Finie en avance · … » (ex. « Faite » une fois l'heure de fin passée) */
  collapsedLabel?: string;
  /** Minutes de chevauchement avec la tâche d'avant (petit chevauchement, affiché à la suite) */
  overlapMinutes?: number;
  /** Vue minimaliste : on est dans le créneau de cette tâche (elle remplace la barre de l'heure) */
  isCurrent?: boolean;
}


export function TaskCard({ task, date, density, onDetailOpen, isPast = false, doneEarlyPlannedEnd, collapsedLabel, overlapMinutes, isCurrent = false }: TaskCardProps) {
  const { toggleTaskComplete, settings } = useAppStore(
    useShallow(state => ({
      toggleTaskComplete: state.toggleTaskComplete,
      settings: state.settings,
    }))
  );

  const { vibrateSuccess } = useHaptics();
  const [completing, setCompleting] = useState(false);

  const isCompleted =
    task.recurrence !== 'none'
      ? task.completedDates?.includes(date) ?? false
      : task.completed;

  const handleComplete = useCallback(async (e: React.MouseEvent | React.TouchEvent) => {
    // Événement importé : la case « fait » est gardée dans les préférences synchronisées
    if (task.source === 'calendar_ics') setOverride(task.id, { done: !task.completed });
    e.stopPropagation();
    if (completing) return;

    setCompleting(true);
    vibrateSuccess();

    if (settings.soundEnabled) {
      playCompletionSound(settings.soundPreset);
    }

    await toggleTaskComplete(task.id, date);
    setTimeout(() => setCompleting(false), 350);
  }, [task.id, date, completing, toggleTaskComplete, vibrateSuccess, settings.soundEnabled, settings.soundPreset]);

  // Jour entier (créé ici ou importé, 1440 min) : hauteur minimale, la durée n'a pas de sens sur la timeline
  const cardHeight = heightFor(task.isAllDay || task.startTime === null ? 0 : task.durationMinutes, density);
  const startMin = task.startTime ? timeToMinutes(task.startTime) : null;
  // Passée ou faite : en retrait (mais la bulle reste opaque, pour cacher le rail)
  const fade = isCompleted ? 0.58 : isPast ? 0.5 : 1;
  // Repères pour le rail de la timeline (heure actuelle)
  const tl = startMin === null || task.isAllDay ? {} : { 'data-tl-start': startMin, 'data-tl-end': startMin + task.durationMinutes };
  const showDuration = density !== 'minimal' && !task.isAllDay;
  // Temps réel (journal Focus) : seulement en vue complète, sur une tâche passée
  const focusSec = useFocusTotals(st => focusSecondsFor(st.totals, task.id, date));
  const realMinutes = density === 'complete' && isPast && focusSec > 0 ? Math.max(1, Math.round(focusSec / 60)) : 0;
  // Comparaison sur les durées affichées (arrondies) : vert plus rapide, rouge plus lent, neutre sinon
  const shown = (m: number) => formatDuration(m);
  const realColor = !task.durationMinutes || shown(realMinutes) === shown(task.durationMinutes)
    ? 'var(--text-secondary)'
    : realMinutes < task.durationMinutes ? FASTER : SLOWER;
  const showNotes = density === 'complete' && Boolean(task.notes) && !task.isAllDay && task.durationMinutes >= 45;
  const isICS = task.source === 'calendar_ics';
  // Train : la confirmation TGV Max est ouverte (48 h avant le départ) et pas encore faite
  const trainToConfirm = useMemo(() => {
    if (!settings.trainConfirmReminderEnabled || task.trainConfirmed || !task.startTime || !task.date || !isTrainEvent(task)) return false;
    const start = new Date(`${task.date}T${task.startTime}:00`).getTime();
    return Date.now() >= start - TRAIN_CONFIRM_HOURS * 3_600_000 && Date.now() < start;
  }, [settings.trainConfirmReminderEnabled, task]);

  // Finie en avance : une ligne compacte, le temps gagné apparaît en dessous
  // comme temps libre ; la carte reprend sa taille à l'heure de fin prévue.
  if (doneEarlyPlannedEnd && isCompleted) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="relative z-[1] flex items-center gap-2 px-2 py-1 select-none"
        onClick={() => onDetailOpen(task)}
        {...(startMin !== null ? { 'data-tl-start': startMin, 'data-tl-end': startMin, 'data-tl-kind': 'line' } : {})}
      >
        <div className="w-[38px] flex-shrink-0 text-right">
          <span data-tl-label className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {task.startTime}
          </span>
        </div>
        {density !== 'minimal' && (
          <div className="flex w-9 flex-shrink-0 justify-center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full" style={{ backgroundColor: task.color }}>
              <Check size={15} color="#FFFFFF" strokeWidth={3} />
            </div>
          </div>
        )}
        <div
          className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 min-w-0 cursor-pointer"
          style={{ backgroundColor: `${task.color}18`, border: `1px solid ${task.color}40` }}
        >
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate line-through" style={{ color: 'var(--text-secondary)' }}>
              {task.title}
            </p>
            <p className="text-[11px] font-medium" style={{ color: '#10B981' }}>
              {collapsedLabel ?? `Finie en avance · fin prévue ${doneEarlyPlannedEnd}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleComplete}
            className="-mr-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full"
            aria-label="Marquer comme non terminée"
          >
            <div className="flex h-5 w-5 items-center justify-center rounded-full" style={{ backgroundColor: task.color }}>
              <Check size={12} color="#FFFFFF" strokeWidth={3} />
            </div>
          </button>
        </div>
      </motion.div>
    );
  }

  // Minimaliste : une ligne par tâche (heure · titre · case).
  // Tâche en cours : la ligne grandit, l'heure de début passe à la couleur de l'app (pas de barre d'heure)
  if (density === 'minimal') {
    const accent = settings.accentColor;
    const endLabel = task.startTime ? minutesToTime(timeToMinutes(task.startTime) + task.durationMinutes) : '';
    return (
      <motion.div
        key="minimal" // élément distinct de la vue complète : sinon son décalage d'entrée (x) restait figé
        layout
        className={`flex items-center gap-3 px-3 select-none ${isCurrent ? 'py-1.5' : 'py-0.5'}`}
        style={{ opacity: isCompleted ? 0.58 : isPast ? 0.5 : 1 }}
        onClick={() => onDetailOpen(task)}
        data-current={isCurrent ? '1' : undefined}
      >
        <div className="w-11 flex-shrink-0 text-right">
          <span className={`tabular-nums ${isCurrent ? 'text-[13px] font-bold' : 'text-[11px] font-medium'}`}
            style={{ color: isCurrent ? accent : 'var(--text-secondary)' }}>
            {task.startTime ?? (task.isAllDay ? 'Jour' : '')}
          </span>
        </div>
        <div
          className={`flex flex-1 items-center rounded-xl min-w-0 cursor-pointer ${isCurrent ? 'gap-3 pl-3.5 pr-1.5' : 'gap-2.5 pl-3 pr-1'}`}
          style={{
            backgroundColor: isCurrent ? `${task.color}24` : 'var(--bg-secondary)',
            borderLeft: `${isCurrent ? 4 : 3}px solid ${task.color}`,
            minHeight: isCurrent ? 64 : 44,
            boxShadow: isCurrent ? `0 0 0 1px ${task.color}55` : undefined,
          }}
        >
          <DynamicIcon name={task.icon} size={isCurrent ? 19 : 15} color={task.color} />
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate font-semibold ${isCurrent ? 'text-[16px]' : 'text-sm'}`}
              style={{
                color: isCompleted ? 'var(--text-secondary)' : 'var(--text-primary)',
                textDecoration: isCompleted ? 'line-through' : 'none',
              }}
            >
              {task.title}
            </span>
            {isCurrent && (
              <span className="block text-[11px] font-semibold" style={{ color: accent }}>En cours · jusqu'à {endLabel}</span>
            )}
          </span>
          <button
            type="button"
            onClick={handleComplete}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
            aria-label={isCompleted ? 'Marquer comme non terminée' : 'Marquer comme terminée'}
          >
            <div
              className={`flex items-center justify-center rounded-full border-2 ${isCurrent ? 'h-6 w-6' : 'h-5 w-5'}`}
              style={{ borderColor: task.color, backgroundColor: isCompleted ? task.color : 'transparent' }}
            >
              {isCompleted && <Check size={11} color="#FFFFFF" strokeWidth={3} />}
            </div>
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      key="full"
      layout
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      // Pas de glisser-déposer : sur mobile, faire défiler la liste déplaçait
      // des tâches par erreur. On décale une tâche depuis sa fiche.
      className="relative z-[1] flex items-stretch gap-2 px-2 py-1 select-none"
      onClick={() => onDetailOpen(task)}
      style={{ minHeight: `${cardHeight + 8}px` }}
      {...tl}
    >
      {/* Colonne horaire à gauche, alignée sur le centre de la bulle */}
      <div className="flex h-9 w-[38px] flex-shrink-0 items-center justify-end">
        <span data-tl-label className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-secondary)', opacity: fade }}>
          {task.startTime ?? (task.isAllDay ? 'Jour' : '')}
        </span>
      </div>

      {/* Bulle d'icône (opaque : le rail de la timeline passe derrière) */}
      <div className="flex w-9 flex-shrink-0 flex-col items-center">
        <div
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full"
          style={{ background: tintedBg(task.color, fade < 1 && !isEmbedded ? '14' : '26'), boxShadow: `inset 0 0 0 2px ${task.color}${fade < 1 && !isEmbedded ? '28' : '50'}` }}
        >
          {/* Sur PC, l'icône garde toute son opacité même pour une tâche passée */}
          <span style={{ opacity: isEmbedded ? 1 : fade }}><DynamicIcon name={task.icon} size={17} color={task.color} /></span>
        </div>
      </div>

      {/* Contenu principal de la tâche */}
      <motion.div
        className="flex min-w-0 flex-1 items-center gap-1 rounded-2xl py-2 pl-3 pr-1 cursor-pointer"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: isICS ? `1.5px dashed ${task.color}70` : '1px solid var(--border-subtle)',
        }}
        animate={{ opacity: fade }}
        whileTap={{ scale: 0.985 }}
      >
        <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
          {/* Ligne durée + récurrence + énergie (l'heure est dans la colonne de gauche) */}
          {(
            <div className="flex items-center gap-1.5 flex-wrap">
              {task.recurrence !== 'none' && (
                <Repeat size={11} style={{ color: 'var(--text-secondary)' }} />
              )}
              {task.fixedTime && <Lock size={11} style={{ color: 'var(--text-secondary)' }} aria-label="Horaire fixe" />}
              {isICS && <SourceBadge task={task} />}
              {trainToConfirm && (
                <span className="rounded-full px-1.5 py-px text-[10px] font-bold" style={{ backgroundColor: '#FF9F0A26', color: '#FF9F0A' }}>TGV Max à confirmer</span>
              )}
              {showDuration && (
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {/* Vue complète, tâche passée : « prévu — réel » (temps travaillé en mode Focus) */}
                  {realMinutes > 0 ? (
                    <>{formatDuration(task.durationMinutes)} — <span className="font-semibold" style={{ color: realColor }}>{formatDuration(realMinutes)}</span></>
                  ) : <>({formatDuration(task.durationMinutes)})</>}
                </span>
              )}
              {settings.energyMonitorEnabled && task.energyLevel > 0 && density === 'complete' && (
                <span className="text-[10px]">
                  {'🔥'.repeat(task.energyLevel)}
                </span>
              )}
              {settings.energyMonitorEnabled && task.energyLevel === -1 && density === 'complete' && (
                <span className="text-[10px]">⚡</span>
              )}
              {!!overlapMinutes && (
                <span className="rounded-full px-1.5 py-px text-[10px] font-semibold" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-secondary)' }}>
                  chevauche {formatDuration(overlapMinutes)}
                </span>
              )}
            </div>
          )}

          {/* Titre */}
          <span
            className="text-[15px] font-semibold leading-snug line-clamp-2"
            style={{
              color: isCompleted ? 'var(--text-secondary)' : 'var(--text-primary)',
              textDecoration: isCompleted ? 'line-through' : 'none',
            }}
          >
            {task.title}
          </span>

          {/* Notes (mode complet) */}
          {showNotes && (
            <span className="text-xs line-clamp-1 opacity-75" style={{ color: 'var(--text-secondary)' }}>
              {task.notes}
            </span>
          )}

          {/* Sous-tâches */}
          {density === 'complete' && task.subtasks.length > 0 && (
            <div className="flex items-center gap-1.5 mt-1">
              <div className="h-1 flex-1 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--border-subtle)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.round((subtaskDoneCount(task, date) / task.subtasks.length) * 100)}%`,
                    backgroundColor: task.color,
                  }}
                />
              </div>
              <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {subtaskDoneCount(task, date)}/{task.subtasks.length}
              </span>
            </div>
          )}
        </div>

        {/* Cercle de complétion tactile ≥ 44px (pas pour un événement importé : lecture seule) */}
        {<motion.button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={handleComplete}
          whileTap={{ scale: 0.85 }}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full"
          aria-label={isCompleted ? 'Marquer comme non terminée' : 'Marquer comme terminée'}
        >
          <div
            className="flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors"
            style={{
              borderColor: task.color,
              backgroundColor: isCompleted ? task.color : 'transparent',
            }}
          >
            <AnimatePresence mode="wait">
              {isCompleted && (
                <motion.div
                  key="checked"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                >
                  <Check size={14} strokeWidth={3} color="#FFFFFF" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.button>}
      </motion.div>
    </motion.div>
  );
}
