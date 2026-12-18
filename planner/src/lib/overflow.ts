// Tâche qui déborde : on la rallonge et on repousse les tâches décalables qui suivent,
// seulement autant que nécessaire (le temps libre absorbe le décalage). Une tâche à horaire
// fixe (ou un événement importé) ne bouge jamais : on la contourne, et on signale le chevauchement.
import { create } from 'zustand';
import type { TaskItem } from '@/types';
import { getTasksForDate, timeToMinutes } from './dateUtils';

export const isFixed = (t: TaskItem) => !!t.fixedTime || t.source === 'calendar_ics';

const doneOn = (t: TaskItem, date: string) => (t.recurrence !== 'none' ? t.completedDates?.includes(date) ?? false : t.completed);

export interface ShiftMove { task: TaskItem; from: number; to: number }
export interface OverflowPlan {
  /** Nouvelle fin de la tâche qui déborde (minutes depuis minuit) */
  newEnd: number;
  moves: ShiftMove[];
  /** Tâches fixes que la tâche rallongée (ou une tâche décalée) chevauche */
  clashes: TaskItem[];
  /** Tâches qui ne tiennent plus avant minuit (laissées en place) */
  noRoom: TaskItem[];
}

export function planOverflow(all: TaskItem[], date: string, task: TaskItem, extra: number): OverflowPlan {
  const start = timeToMinutes(task.startTime!);
  const newEnd = start + task.durationMinutes + extra;
  const day = getTasksForDate(all, date)
    .filter(t => t.id !== task.id && t.startTime && !t.isAllDay && !doneOn(t, date))
    .map(t => ({ t, s: timeToMinutes(t.startTime!), d: t.durationMinutes }))
    .filter(x => x.s >= start)
    .sort((a, b) => a.s - b.s || a.d - b.d);
  const fixed = day.filter(x => isFixed(x.t));
  const moves: ShiftMove[] = [];
  const clashes: TaskItem[] = [];
  const noRoom: TaskItem[] = [];
  let cursor = newEnd;
  for (const x of day) {
    if (isFixed(x.t)) continue;
    // Pas touchée par le débordement (le temps libre a tout absorbé) : elle reste où elle est
    if (x.s >= cursor) { cursor = Math.max(cursor, x.s + x.d); continue; }
    let s = cursor;
    // On contourne les tâches fixes
    for (let guard = 0; guard < 20; guard++) {
      const hit = fixed.find(f => f.s < s + x.d && f.s + f.d > s);
      if (!hit) break;
      s = hit.s + hit.d;
    }
    if (s + x.d > 24 * 60) { noRoom.push(x.t); continue; }
    moves.push({ task: x.t, from: x.s, to: s });
    cursor = s + x.d;
  }
  // Chevauchements restants : une tâche fixe sous la tâche rallongée
  for (const f of fixed) if (f.s < newEnd && f.s + f.d > start) clashes.push(f.t);
  return { newEnd, moves, clashes, noRoom };
}

/** Tâche finie en avance : on rapproche les tâches décalables qui suivent du temps gagné,
 *  en gardant les petites pauses entre elles. La chaîne s'arrête à la première vraie pause (1 h ou plus).
 *  Une tâche fixe ne bouge pas, et on ne passe jamais par-dessus. */
export function planAdvance(all: TaskItem[], date: string, task: TaskItem, nowMin: number): OverflowPlan {
  const start = timeToMinutes(task.startTime!);
  const end = start + task.durationMinutes;
  const gain = end - nowMin;
  const day = getTasksForDate(all, date)
    .filter(t => t.id !== task.id && t.startTime && !t.isAllDay && !doneOn(t, date))
    .map(t => ({ t, s: timeToMinutes(t.startTime!), d: t.durationMinutes }))
    .filter(x => x.s >= end - 1)
    .sort((a, b) => a.s - b.s || a.d - b.d);
  const fixed = day.filter(x => isFixed(x.t));
  const moves: ShiftMove[] = [];
  let cursor = nowMin;
  let prevEnd = end;
  for (const x of day) {
    // Une vraie pause (1 h ou plus) dans le planning d'origine arrête la chaîne : la soirée ne bouge pas
    if (x.s - prevEnd >= 60) break;
    prevEnd = Math.max(prevEnd, x.s + x.d);
    if (isFixed(x.t)) { cursor = Math.max(cursor, x.s + x.d); continue; }
    let s = Math.max(cursor, x.s - gain);
    // Ne pas remonter par-dessus une tâche fixe : on reste après elle
    for (const f of fixed) if (f.s < x.s && f.s + f.d > s) s = Math.max(s, f.s + f.d);
    if (s < x.s) moves.push({ task: x.t, from: x.s, to: s });
    cursor = Math.max(cursor, Math.min(s, x.s) + x.d);
  }
  return { newEnd: nowMin, moves, clashes: [], noRoom: [] };
}

/** Feuille « Ça déborde » ouverte pour une tâche (partagée entre la fiche et la question automatique) */
export const useOverflow = create<{
  target: { task: TaskItem; date: string; extra: number; mode?: 'overflow' | 'advance' } | null;
  open: (task: TaskItem, date: string, extra?: number, mode?: 'overflow' | 'advance') => void;
  close: () => void;
}>(set => ({
  target: null,
  open: (task, date, extra = 15, mode = 'overflow') => set({ target: { task, date, extra, mode } }),
  close: () => set({ target: null }),
}));
