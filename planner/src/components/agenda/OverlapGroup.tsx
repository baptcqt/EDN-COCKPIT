// Tâches qui se chevauchent : une seule carte pleine largeur, une ligne par tâche (heure · titre · rond).
// Les titres restent lisibles (plus de colonnes étroites) ; la carte garde la hauteur du créneau couvert.
import { motion } from 'framer-motion';
import { Check, Layers } from 'lucide-react';
import type { TaskItem, DisplayDensity } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { playCompletionSound } from '@/lib/audio';
import { minutesToTime, timeToMinutes } from '@/lib/dateUtils';
import { setOverride } from '@/lib/prefs';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { cardHeight } from './timeline';

interface OverlapGroupProps {
  tasks: TaskItem[];
  date: string;
  onDetailOpen: (task: TaskItem) => void;
  /** Créneau passé ou entièrement fait : cartes en retrait */
  compact?: boolean;
  density?: DisplayDensity;
}

function isDone(task: TaskItem, date: string): boolean {
  return task.recurrence !== 'none' ? task.completedDates?.includes(date) ?? false : task.completed;
}

const LABEL_H = 22;

export function OverlapGroup({ tasks, date, onDetailOpen, compact = false, density = 'complete' }: OverlapGroupProps) {
  const minimal = density === 'minimal';
  const toggleTaskComplete = useAppStore(state => state.toggleTaskComplete);
  const settings = useAppStore(state => state.settings);
  const { vibrateSuccess } = useHaptics();

  const complete = async (task: TaskItem) => {
    if (task.source === 'calendar_ics') setOverride(task.id, { done: !task.completed });
    if (!isDone(task, date)) {
      vibrateSuccess();
      if (settings.soundEnabled) playCompletionSound(settings.soundPreset);
    }
    await toggleTaskComplete(task.id, date);
  };

  const sorted = [...tasks].sort((a, b) => timeToMinutes(a.startTime!) - timeToMinutes(b.startTime!) || b.durationMinutes - a.durationMinutes);
  const start0 = timeToMinutes(sorted[0].startTime!);
  const end = Math.max(...tasks.map(t => timeToMinutes(t.startTime!) + t.durationMinutes));
  const allDone = tasks.every(t => isDone(t, date));

  return (
    <div className={`relative z-[1] flex ${minimal ? 'gap-3 px-3 py-0.5' : 'gap-2 px-2 py-1'}`} data-tl-start={start0} data-tl-end={end}>
      {/* Heure de début du groupe, alignée sur la bulle (vue minimaliste : comme les autres lignes, sans bulle) */}
      <div className={`flex flex-shrink-0 justify-end ${minimal ? 'h-[22px] w-11 items-center' : 'h-9 w-[38px] items-center'}`}>
        <span data-tl-label className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          {minutesToTime(start0)}
        </span>
      </div>
      {/* Bulle sur le rail */}
      {!minimal && <div className="flex w-9 flex-shrink-0 justify-center">
        <div className="flex h-9 w-9 items-center justify-center rounded-full"
          style={{ background: 'linear-gradient(var(--bg-secondary), var(--bg-secondary))', boxShadow: 'inset 0 0 0 2px var(--border-subtle)' }}>
          <Layers size={16} style={{ color: 'var(--text-secondary)' }} />
        </div>
      </div>}

      <div className="min-w-0 flex-1">
        <p className="flex items-center justify-center gap-1 text-[11px] font-semibold" style={{ height: LABEL_H, color: 'var(--text-secondary)' }}>
          {tasks.length} tâches en même temps{compact && allDone ? ' · toutes faites ✓' : ''}
        </p>
        <div
          className={`flex flex-col overflow-hidden ${minimal ? 'rounded-xl' : 'rounded-2xl'}`}
          style={{
            minHeight: minimal ? undefined : cardHeight(end - start0, density) - LABEL_H,
            backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)',
            opacity: compact && allDone ? 0.58 : 1,
          }}
        >
          {sorted.map((task, i) => {
            const done = isDone(task, date);
            const isICS = task.source === 'calendar_ics';
            const tEnd = minutesToTime(timeToMinutes(task.startTime!) + task.durationMinutes);
            return (
              <motion.div
                key={task.id}
                whileTap={{ scale: 0.98 }}
                onClick={() => onDetailOpen(task)}
                className={`relative flex cursor-pointer items-center gap-2 select-none ${minimal ? 'px-2.5 py-1' : 'px-3 py-2'}`}
                style={{
                  borderTop: i > 0 ? '1px solid var(--border-subtle)' : undefined,
                  boxShadow: `inset 3px 0 0 ${task.color}`,
                  opacity: !done && compact ? 0.6 : 1,
                }}
              >
                {/* Événement d'un calendrier partagé : liseré en pointillés autour de sa ligne */}
                {isICS && <span aria-hidden className="pointer-events-none absolute inset-1 rounded-xl" style={{ border: `1.5px dashed ${task.color}70` }} />}
                {!minimal && <DynamicIcon name={task.icon} size={15} color={task.color} />}
                <div className="min-w-0 flex-1" style={{ opacity: done ? 0.58 : 1 }}>
                  {!minimal && (
                    <span className="block text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {task.startTime}–{tEnd}
                    </span>
                  )}
                  <span
                    className="block truncate text-[14px] font-semibold leading-snug"
                    style={{ color: done ? 'var(--text-secondary)' : 'var(--text-primary)', textDecoration: done ? 'line-through' : 'none' }}
                  >
                    {minimal && <span className="mr-1.5 text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-secondary)' }}>{task.startTime}</span>}
                    {task.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); void complete(task); }}
                  className="-mr-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full"
                  aria-label={done ? 'Marquer comme non terminée' : 'Marquer comme terminée'}
                >
                  <div className="flex h-5 w-5 items-center justify-center rounded-full border-2"
                    style={{ borderColor: task.color, backgroundColor: done ? task.color : 'transparent' }}>
                    {done && <Check size={11} color="#FFFFFF" strokeWidth={3} />}
                  </div>
                </button>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
