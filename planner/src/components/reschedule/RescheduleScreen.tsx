// Interface Replanifier – swipe cards + boutons rapides pour les tâches passées non terminées
import { useState, useMemo, useEffect, useRef } from 'react';
import { useEscape } from '@/hooks/useEscape';
import { format, isToday, isTomorrow, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { motion, useMotionValue, useTransform, useMotionValueEvent, AnimatePresence } from 'framer-motion';
import { Check, Inbox, ArrowUp, Trash2, Sparkles, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { playSwipeSound } from '@/lib/audio';
import { computeFreeSlots, getTasksForDate, toLocalDateStr } from '@/lib/dateUtils';
import { addDays } from 'date-fns';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import type { TaskItem } from '@/types';
import { isOverdue, replannedElsewhere } from '@/lib/reminders';

/**
 * Cherche le prochain créneau libre assez long, à partir de maintenant
 * (jamais dans le passé), aujourd'hui puis les jours suivants (8h–23h).
 */
function findNextSlot(
  allTasks: TaskItem[],
  plannedExtra: TaskItem[],
  durationMinutes: number
): { date: string; startTime: string } {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const dayStart = 8 * 60;
  const dayEnd = 23 * 60;

  for (let offset = 0; offset < 14; offset++) {
    const date = toLocalDateStr(addDays(now, offset));
    const start = offset === 0
      ? Math.max(dayStart, Math.ceil((nowMinutes + 1) / 15) * 15)
      : dayStart;
    if (start >= dayEnd) continue;

    const dayTasks = [
      ...getTasksForDate(allTasks, date),
      ...plannedExtra.filter(t => t.date === date),
    ].filter(t => t.startTime !== null && !t.isAllDay);

    const slot = computeFreeSlots(dayTasks, start, dayEnd)
      .find(s => s.durationMinutes >= Math.min(durationMinutes, dayEnd - dayStart));
    if (slot) return { date, startTime: slot.startTime };
  }

  return { date: toLocalDateStr(addDays(now, 1)), startTime: '09:00' };
}

/** « aujourd'hui à 23:15 », « demain à 09:00 », « lundi 30 nov. à 09:00 » */
function humanSlot(date: string, time: string | null): string {
  const d = parseISO(date);
  const day = isToday(d) ? "aujourd'hui" : isTomorrow(d) ? 'demain' : format(d, 'EEEE d MMM', { locale: fr });
  return time ? `${day} à ${time}` : day;
}

const SWIPE_THRESHOLD = 75;
type SwipeDir = 'right' | 'left' | 'up' | 'down';

/** Même règle que le lâcher : l'axe dominant l'emporte, une seule action possible. */
function dirFrom(ox: number, oy: number): SwipeDir | null {
  if (Math.abs(ox) < 12 && Math.abs(oy) < 12) return null;
  if (Math.abs(oy) > Math.abs(ox)) return oy < 0 ? 'up' : 'down';
  return ox > 0 ? 'right' : 'left';
}

interface SwipeCardProps {
  task: TaskItem;
  onSwipeRight: () => void;
  onSwipeLeft: () => void;
  onSwipeUp: () => void;
  onSwipeDown: () => void;
  /** Créneau où « Replanifier » placera la tâche */
  nextSlot: { date: string; startTime: string };
}

function SwipeCard({ task, onSwipeRight, onSwipeLeft, onSwipeUp, onSwipeDown, nextSlot }: SwipeCardProps) {
  const settings = useAppStore(state => state.settings);
  const { vibrateSuccess, vibrateError, vibrateMedium } = useHaptics();

  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const rotate = useTransform(x, [-150, 150], [-14, 14]);
  const [drag, setDrag] = useState<{ dir: SwipeDir | null; armed: boolean; progress: number }>(
    { dir: null, armed: false, progress: 0 }
  );
  const update = () => {
    const ox = x.get(), oy = y.get();
    const dir = dirFrom(ox, oy);
    const dist = dir === 'up' || dir === 'down' ? Math.abs(oy) : Math.abs(ox);
    const armed = dir !== null && dist > SWIPE_THRESHOLD;
    const progress = dir ? Math.min(1, dist / SWIPE_THRESHOLD) : 0;
    setDrag(prev => {
      if (armed && !prev.armed) vibrateMedium();
      if (prev.dir === dir && prev.armed === armed && Math.abs(prev.progress - progress) < 0.05) return prev;
      return { dir, armed, progress };
    });
  };
  useMotionValueEvent(x, 'change', update);
  useMotionValueEvent(y, 'change', update);

  const actions: Record<SwipeDir, { label: string; detail: string; icon: typeof Check; color: string }> = {
    right: { label: 'Terminée', detail: 'Cochée comme faite', icon: Check, color: '#22C55E' },
    left: { label: 'Boîte', detail: 'Rangée dans ta Boîte, sans date', icon: Inbox, color: '#9CA3AF' },
    up: { label: 'Replanifier', detail: `Déplacée ${humanSlot(nextSlot.date, nextSlot.startTime)}`, icon: ArrowUp, color: '#3B82F6' },
    down: { label: 'Supprimer', detail: 'Supprimée définitivement', icon: Trash2, color: '#EF4444' },
  };
  const active = drag.dir ? actions[drag.dir] : null;

  const handleDragEnd = (_: unknown, info: { offset: { x: number; y: number } }) => {
    const { x: ox, y: oy } = info.offset;
    const threshold = SWIPE_THRESHOLD;

    if (Math.abs(oy) > Math.abs(ox)) {
      if (oy < -threshold) {
        vibrateSuccess();
        if (settings.soundEnabled) playSwipeSound('up');
        onSwipeUp();
      } else if (oy > threshold) {
        vibrateError();
        if (settings.soundEnabled) playSwipeSound('down');
        onSwipeDown();
      }
    } else {
      if (ox > threshold) {
        vibrateSuccess();
        if (settings.soundEnabled) playSwipeSound('right');
        onSwipeRight();
      } else if (ox < -threshold) {
        vibrateMedium();
        if (settings.soundEnabled) playSwipeSound('left');
        onSwipeLeft();
      }
    }
  };

  return (
    <motion.div
      style={{ x, y, rotate }}
      drag
      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
      dragElastic={0.8}
      onDragEnd={handleDragEnd}
      whileTap={{ scale: 1.02 }}
      className="absolute inset-0 cursor-grab active:cursor-grabbing"
    >
      {/* Une seule action affichée, au centre : celle qui aura lieu au lâcher */}
      {active && (
        <div
          className="absolute inset-x-0 top-0 h-64 z-10 flex items-center justify-center rounded-3xl pointer-events-none"
          style={{ backgroundColor: `rgba(0,0,0,${0.25 + 0.4 * drag.progress})` }}
        >
          <div
            className="mx-6 flex flex-col items-center gap-1.5 rounded-2xl border-2 px-5 py-3 text-center"
            style={{
              borderColor: active.color,
              backgroundColor: `${active.color}26`,
              opacity: 0.35 + 0.65 * drag.progress,
              transform: `scale(${drag.armed ? 1.06 : 0.92 + 0.08 * drag.progress})`,
              transition: 'transform 120ms ease-out',
            }}
          >
            <div className="flex items-center gap-2">
              <active.icon size={22} color={active.color} />
              <span className="text-lg font-bold" style={{ color: active.color }}>{active.label}</span>
            </div>
            <span className="text-sm font-medium text-white">{active.detail}</span>
            <span className="text-xs text-white/70">
              {drag.armed ? 'Lâche pour valider' : 'Continue à glisser…'}
            </span>
          </div>
        </div>
      )}

      <div
        className="rounded-3xl p-6 h-64 flex flex-col justify-between shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: `2px solid ${task.color}40`,
        }}
      >
        <div className="flex items-start gap-4">
          <div
            className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: `${task.color}25` }}
          >
            <DynamicIcon name={task.icon} size={28} color={task.color} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold truncate" style={{ color: 'var(--text-primary)' }}>
              {task.title}
            </h2>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {task.date ? (h => h[0].toUpperCase() + h.slice(1))(humanSlot(task.date, task.startTime)) : 'Sans date'}
            </p>
          </div>
        </div>

        {task.notes && (
          <p className="text-sm line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
            {task.notes}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 mt-auto text-xs font-medium">
          <span className="text-green-500">→ Terminée</span>
          <span className="text-gray-400 text-right">← Boîte</span>
          <span className="text-blue-500">↑ Replanifier</span>
          <span className="text-red-500 text-right">↓ Supprimer</span>
        </div>
      </div>
    </motion.div>
  );
}

export function RescheduleScreen({ onClose }: { onClose: () => void }) {
  const {
    tasks, settings, toggleTaskComplete, moveTaskToInbox,
    deleteTask, rescheduleTask, selectedDate,
  } = useAppStore(
    useShallow(state => ({
      tasks: state.tasks,
      settings: state.settings,
      toggleTaskComplete: state.toggleTaskComplete,
      moveTaskToInbox: state.moveTaskToInbox,
      deleteTask: state.deleteTask,
      rescheduleTask: state.rescheduleTask,
      selectedDate: state.selectedDate,
    }))
  );
  useEscape(true, onClose);
  // Version bureau : flèches et Suppr = les quatre gestes de la carte
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const { vibrateMedium } = useHaptics();

  const overdueTasks = useMemo(
    () => tasks.filter(task => isOverdue(task, new Date(), settings) && !replannedElsewhere(task, tasks)),
    [tasks, settings]
  );

  // Tâches déjà traitées dans cette session. On ne s'appuie pas sur un index :
  // chaque action retire la tâche de la liste, un index ferait sauter la suivante.
  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());
  const pendingTasks = useMemo(
    () => overdueTasks.filter(t => !handledIds.has(t.id)),
    [overdueTasks, handledIds]
  );
  const markHandled = (id: string) =>
    setHandledIds(prev => new Set(prev).add(id));

  const handleSwipeRight = async (task: TaskItem) => {
    markHandled(task.id);
    await toggleTaskComplete(task.id, task.date ?? selectedDate);
  };

  const handleSwipeLeft = async (task: TaskItem) => {
    markHandled(task.id);
    await moveTaskToInbox(task.id);
  };

  const handleSwipeUp = async (task: TaskItem) => {
    markHandled(task.id);
    const { date, startTime } = findNextSlot(tasks, [], task.durationMinutes);
    await rescheduleTask(task.id, date, startTime);
  };

  const handleSwipeDown = async (task: TaskItem) => {
    markHandled(task.id);
    await deleteTask(task.id);
  };

  const handleAutoReschedule = async () => {
    vibrateMedium();
    const planned: TaskItem[] = [];

    for (const task of pendingTasks) {
      const { date, startTime } = findNextSlot(tasks, planned, task.durationMinutes);
      await rescheduleTask(task.id, date, startTime);
      planned.push({ ...task, date, startTime, recurrence: 'none' });
    }
    onClose();
  };

  const currentTask = pendingTasks[0];
  keyRef.current = (e: KeyboardEvent) => {
    if (!currentTask || e.ctrlKey || e.metaKey || e.altKey) return;
    const act = { ArrowRight: handleSwipeRight, ArrowLeft: handleSwipeLeft, ArrowUp: handleSwipeUp, Delete: handleSwipeDown }[e.key];
    if (!act) return;
    e.preventDefault();
    void act(currentTask);
  };
  const nextSlot = useMemo(
    () => (currentTask ? findNextSlot(tasks, [], currentTask.durationMinutes) : null),
    [currentTask, tasks]
  );
  const totalCount = handledIds.size + pendingTasks.length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="fixed inset-0 z-50 flex flex-col mx-auto max-w-3xl"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {/* En-tête */}
      <div className="flex-shrink-0 px-4 pt-safe pt-4 pb-3 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Replanifier
          </h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {pendingTasks.length} tâche{pendingTasks.length > 1 ? 's' : ''} passée{pendingTasks.length > 1 ? 's' : ''} en attente
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--bg-secondary)' }}
          aria-label="Fermer"
        >
          <X size={20} style={{ color: 'var(--text-primary)' }} />
        </button>
      </div>

      {/* Zone swipe cards */}
      <div className="flex-1 relative px-4">
        {!currentTask ? (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <div
              className="mb-4 flex h-20 w-20 items-center justify-center rounded-full"
              style={{ backgroundColor: `${settings.accentColor}22` }}
            >
              <Check size={40} style={{ color: settings.accentColor }} />
            </div>
            <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
              Tout est à jour !
            </h2>
            <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
              Aucune tâche passée en attente.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-6 py-3 font-semibold text-white"
              style={{ backgroundColor: settings.accentColor }}
            >
              Retour à l'agenda
            </button>
          </div>
        ) : (
          <>
            <div className="relative h-64 mt-4">
              {pendingTasks[1] && (
                <div
                  className="absolute inset-0 translate-y-3 scale-95 rounded-3xl opacity-50"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
                />
              )}

              <AnimatePresence>
                {currentTask && (
                  <SwipeCard
                    key={currentTask.id}
                    task={currentTask}
                    onSwipeRight={() => void handleSwipeRight(currentTask)}
                    onSwipeLeft={() => void handleSwipeLeft(currentTask)}
                    onSwipeUp={() => void handleSwipeUp(currentTask)}
                    onSwipeDown={() => void handleSwipeDown(currentTask)}
                    nextSlot={nextSlot!}
                  />
                )}
              </AnimatePresence>
            </div>

            <div className="text-center mt-6">
              <span className="text-sm tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {handledIds.size + 1} / {totalCount}
              </span>
            </div>

            {/* Version bureau : la carte se glisse aussi à la souris, ou au clavier */}
            {currentTask && (
              <p className="mt-3 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                Clavier : → terminée · ← Boîte · ↑ replanifier · Suppr supprimer
              </p>
            )}

            {/* 4 boutons d'action directs */}
            {currentTask && (
              <div className="mt-6 flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => void handleSwipeDown(currentTask)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/20 text-red-500"
                  aria-label="Supprimer"
                >
                  <Trash2 size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwipeLeft(currentTask)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-500/20 text-gray-400"
                  aria-label="Boîte de réception"
                >
                  <Inbox size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwipeUp(currentTask)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/20 text-blue-500"
                  aria-label="Replanifier"
                >
                  <ArrowUp size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwipeRight(currentTask)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-green-500/20 text-green-500"
                  aria-label="Terminée"
                >
                  <Check size={20} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Planification automatique en un tap */}
      {currentTask && (
        <div className="flex-shrink-0 px-4 pb-safe pb-8">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => void handleAutoReschedule()}
            className="flex w-full items-center justify-center gap-2 rounded-full py-4 min-h-[52px]"
            style={{ backgroundColor: settings.accentColor }}
          >
            <Sparkles size={18} className="text-white" />
            <span className="font-semibold text-white">
              Replanifie ta journée en un seul tap
            </span>
          </motion.button>
        </div>
      )}
    </motion.div>
  );
}
