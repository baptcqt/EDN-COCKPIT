// Utilitaires pour le calcul des créneaux libres et la gestion des dates
import type { TaskItem, FreeTimeSlot } from '@/types';
import { format, addDays, startOfWeek, parseISO, isToday, isValid, getDaysInMonth } from 'date-fns';
import { fr } from 'date-fns/locale';

/**
 * Retourne la date locale au format YYYY-MM-DD (sans décalage UTC)
 */
export function toLocalDateStr(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

/**
 * Convertit "HH:mm" en minutes depuis minuit
 */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * Convertit des minutes depuis minuit en "HH:mm"
 */
export function minutesToTime(minutes: number): string {
  const clamped = ((minutes % (24 * 60)) + (24 * 60)) % (24 * 60);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formate une durée en minutes en texte humain français
 */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}min`;
}

/**
 * Calcule les créneaux libres dans la journée pour une liste de tâches
 */
export function computeFreeSlots(
  tasks: TaskItem[],
  dayStartMinutes = 0,
  dayEndMinutes = 23 * 60 + 59
): FreeTimeSlot[] {
  const scheduledTasks = tasks
    .filter(t => t.startTime !== null && !t.isAllDay)
    .sort((a, b) => timeToMinutes(a.startTime!) - timeToMinutes(b.startTime!));

  if (scheduledTasks.length === 0) {
    const duration = dayEndMinutes - dayStartMinutes;
    if (duration < 15) return [];
    return [{
      startMinutes: dayStartMinutes,
      endMinutes: dayEndMinutes,
      durationMinutes: duration,
      startTime: minutesToTime(dayStartMinutes),
      endTime: minutesToTime(dayEndMinutes),
    }];
  }

  const freeSlots: FreeTimeSlot[] = [];
  let currentEnd = dayStartMinutes;

  for (const task of scheduledTasks) {
    const taskStart = timeToMinutes(task.startTime!);
    const taskEnd = taskStart + task.durationMinutes;

    if (taskStart - currentEnd >= 15) {
      freeSlots.push({
        startMinutes: currentEnd,
        endMinutes: taskStart,
        durationMinutes: taskStart - currentEnd,
        startTime: minutesToTime(currentEnd),
        endTime: minutesToTime(taskStart),
      });
    }

    currentEnd = Math.max(currentEnd, taskEnd);
  }

  if (dayEndMinutes - currentEnd >= 15) {
    freeSlots.push({
      startMinutes: currentEnd,
      endMinutes: dayEndMinutes,
      durationMinutes: dayEndMinutes - currentEnd,
      startTime: minutesToTime(currentEnd),
      endTime: minutesToTime(dayEndMinutes),
    });
  }

  return freeSlots;
}

/**
 * Génère un message naturel pour un créneau libre
 */
export function freeSlotMessage(durationMinutes: number): string {
  const dur = formatDuration(durationMinutes);
  if (durationMinutes >= 240) {
    return `Rêve grand avec ${dur}`;
  }
  if (durationMinutes <= 45) {
    return `Il te restera ${dur} de libre`;
  }
  const messages = [
    `Rêve grand avec ${dur}`,
    `Il te restera ${dur} de libre`,
    `Profite de ${dur} de liberté`,
    `Un beau créneau de ${dur}`,
  ];
  return messages[Math.floor(durationMinutes % messages.length)];
}

/**
 * Retourne les tâches d'une date spécifique (YYYY-MM-DD)
 * Inclut les tâches récurrentes correspondantes
 */
export function getTasksForDate(allTasks: TaskItem[], dateStr: string): TaskItem[] {
  const date = parseISO(dateStr);
  const dayOfWeek = date.getDay();

  return allTasks.filter(task => {
    if (task.recurrence !== 'none' && task.excludedDates?.includes(dateStr)) return false;
    // Jours choisis : même le jour de départ doit être un jour coché
    if (task.recurrence === 'custom' && !(task.recurrenceDays ?? []).includes(dayOfWeek)) return false;
    if (task.date === dateStr) return true;
    if (!task.date) return false;

    const taskDate = parseISO(task.date);
    if (!isValid(taskDate)) return false;

    switch (task.recurrence) {
      case 'daily':
        return taskDate <= date;
      case 'weekdays':
        return taskDate <= date && dayOfWeek >= 1 && dayOfWeek <= 5;
      case 'weekly':
        return taskDate <= date && date.getDay() === taskDate.getDay();
      case 'custom':
        return taskDate <= date; // le jour de la semaine est déjà vérifié plus haut
      case 'monthly':
        // Le 31 tombe le dernier jour des mois plus courts (30, 28/29 février)
        return taskDate <= date &&
          date.getDate() === Math.min(taskDate.getDate(), getDaysInMonth(date));
      default:
        return false;
    }
  }).map(task => {
    if (task.recurrence !== 'none' && task.date !== dateStr) {
      return {
        ...task,
        id: `${task.id}__${dateStr}`,
        date: dateStr,
        completed: task.completedDates?.includes(dateStr) ?? false,
      };
    }
    return task;
  });
}

/**
 * Retourne les 7 jours d'une semaine
 */
export function getWeekDays(referenceDate: Date, startFromMonday = true): Date[] {
  const start = startOfWeek(referenceDate, { weekStartsOn: startFromMonday ? 1 : 0 });
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/**
 * Formate une date en "28 novembre 2026"
 */
export function formatFullDate(date: Date): string {
  return format(date, "d MMMM yyyy", { locale: fr });
}

/**
 * Génère un ID unique
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * Calcule la phase du cycle menstruel pour une date donnée
 */
export function getCyclePhase(
  dateStr: string,
  lastPeriodStart: string,
  cycleLength: number,
  periodLength: number
): 'menstrual' | 'follicular' | 'ovulatory' | 'luteal' {
  const date = parseISO(dateStr);
  const periodStart = parseISO(lastPeriodStart);
  const diffDays = Math.floor((date.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24));
  const safeCycleLen = Math.max(20, cycleLength || 28);
  const cycleDay = ((diffDays % safeCycleLen) + safeCycleLen) % safeCycleLen + 1;

  if (cycleDay <= periodLength) return 'menstrual';
  if (cycleDay <= Math.floor(safeCycleLen * 0.43)) return 'follicular';
  if (cycleDay <= Math.floor(safeCycleLen * 0.57)) return 'ovulatory';
  return 'luteal';
}

export { isToday, format };

/** Jours (0 = dim … 6 = sam) couverts par une récurrence hebdomadaire, ou null si elle n'en a pas. */
export function recurrenceWeekdays(
  recurrence: TaskItem['recurrence'],
  recurrenceDays: number[] | undefined,
  date: string | null
): number[] | null {
  if (recurrence === 'custom') return [...(recurrenceDays ?? [])].sort();
  if (recurrence === 'weekdays') return [1, 2, 3, 4, 5];
  if (recurrence === 'daily') return [0, 1, 2, 3, 4, 5, 6];
  if (recurrence === 'weekly' && date) return [parseISO(date).getDay()];
  return null;
}

/** Libellé lisible d'une récurrence (« Lun, Mer, Ven », « Tous les jours »…). */
export function recurrenceLabel(task: Pick<TaskItem, 'recurrence' | 'recurrenceDays' | 'date'>): string {
  const SHORT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  switch (task.recurrence) {
    case 'none': return 'Aucune';
    case 'daily': return 'Tous les jours';
    case 'weekdays': return 'Du lundi au vendredi';
    case 'monthly': return 'Chaque mois';
    default: {
      const days = recurrenceWeekdays(task.recurrence, task.recurrenceDays, task.date) ?? [];
      if (days.length === 7) return 'Tous les jours';
      // Ordre lundi → dimanche
      return [1, 2, 3, 4, 5, 6, 0].filter(d => days.includes(d)).map(d => SHORT[d]).join(', ') || 'Aucun jour';
    }
  }
}

/**
 * Sous-tâche cochée pour cette occurrence ? Pour une tâche récurrente, chaque
 * date a ses propres coches ; avant la première coche d'une date, on reprend
 * l'ancien état partagé seulement si l'occurrence a été terminée ce jour-là.
 */
export function isSubtaskDone(task: TaskItem, subtaskId: string, date: string): boolean {
  const sub = task.subtasks.find(s => s.id === subtaskId);
  if (!sub) return false;
  if (task.recurrence === 'none') return sub.completed;
  const forDate = task.subtaskDates?.[date];
  if (forDate) return forDate.includes(subtaskId);
  return sub.completed && (task.completedDates ?? []).includes(date);
}

export function subtaskDoneCount(task: TaskItem, date: string): number {
  return task.subtasks.filter(s => isSubtaskDone(task, s.id, date)).length;
}
