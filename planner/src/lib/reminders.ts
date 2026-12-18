// Calcul des rappels (partagé entre les rappels dans l'app et la synchronisation
// vers le serveur de notifications push) :
// - alertes des tâches (au début, 5 / 15 / 60 min avant)
// - tâche en retard : pas cochée 10 min après sa fin
// - plan du matin : résumé de la journée
// - rappel du soir : faire le point et replanifier ce qui n'a pas été fait
import { isSportTask } from '@/sport/hevy';
import { addDays } from 'date-fns';
import type { AppSettings, TaskItem } from '@/types';
import { getTasksForDate, toLocalDateStr, timeToMinutes, minutesToTime } from './dateUtils';

export type ReminderKind = 'task' | 'late' | 'morning' | 'evening' | 'train';

export interface Reminder {
  id: string; // stable, sert aussi de tag de notification
  kind: ReminderKind;
  taskId: string | null;
  date: string; // jour concerné (YYYY-MM-DD)
  fireAt: number; // timestamp ms (absolu, donc indépendant du fuseau)
  title: string;
  body: string;
  url: string; // page ouverte au clic sur la notification
  subject?: string; // titre de la tâche (affichage dans l'app)
}

export type ReminderOptions = Pick<
  AppSettings,
  'overdueRemindersEnabled' | 'morningPlanEnabled' | 'morningPlanTime' | 'rescheduleReminderTime'
> & Partial<Pick<AppSettings, 'trainConfirmReminderEnabled'>>;

/** Délai avant le départ à partir duquel on peut confirmer un TGV Max */
export const TRAIN_CONFIRM_HOURS = 48;

/** Un trajet en train (événement importé ou tâche) : TGV, Ouigo, SNCF, « Train vers… »… */
export function isTrainEvent(task: Pick<TaskItem, 'title' | 'notes'>): boolean {
  const text = `${task.title} ${task.notes ?? ''}`;
  return /\b(tgv|ouigo|inoui|intercit[ée]s|eurostar|lyria|sncf|train|trajet en train)\b/i.test(text);
}

export const LATE_DELAY_MINUTES = 10;
export const RESCHEDULE_URL = '/?replanifier=1';

function baseId(id: string): string {
  return id.includes('__') ? id.split('__')[0] : id;
}

function atTime(day: Date, time: string): number {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + timeToMinutes(time) * 60_000;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}

function taskAlertBody(task: TaskItem, offset: number): string {
  const start = task.startTime!;
  const end = minutesToTime(timeToMinutes(start) + task.durationMinutes);
  if (offset === 0) return `C'est l'heure ! ${start} – ${end}`;
  const delay = offset >= 60 && offset % 60 === 0 ? `${offset / 60} h` : `${offset} min`;
  return `Dans ${delay} · ${start} – ${end}`;
}

/**
 * Liste les rappels dont l'heure de déclenchement est dans [fromMs, toMs].
 * Sans options, seules les alertes des tâches sont calculées.
 */
export function computeReminders(
  tasks: TaskItem[],
  fromMs: number,
  toMs: number,
  options?: Partial<ReminderOptions>
): Reminder[] {
  const reminders: Reminder[] = [];
  const firstDay = new Date(fromMs);
  firstDay.setHours(0, 0, 0, 0);
  // Une alerte peut précéder la tâche (jusqu'à 1 h) : on inclut le lendemain
  // +1 jour : une alerte peut précéder la tâche ; +2 jours : rappel train 48 h avant
  const days = Math.ceil((toMs - firstDay.getTime()) / 86_400_000) + (options?.trainConfirmReminderEnabled ? 3 : 1);
  const inRange = (t: number) => t >= fromMs && t <= toMs;

  for (let i = 0; i <= days; i++) {
    const day = addDays(firstDay, i);
    const date = toLocalDateStr(day);
    const dayTasks = getTasksForDate(tasks, date);

    for (const task of dayTasks) {
      if (!task.startTime || task.isAllDay || task.completed) continue;
      const start = atTime(day, task.startTime);
      const id = baseId(task.id);

      for (const offset of new Set(task.alerts ?? [])) {
        const fireAt = start - offset * 60_000;
        if (!inRange(fireAt)) continue;
        reminders.push({
          id: `${id}|${date}|${offset}`, kind: 'task', taskId: id, date, fireAt,
          title: task.title, body: taskAlertBody(task, offset), url: '/', subject: task.title,
        });
      }

      // Train : « Confirme ton TGV Max » 48 h avant le départ, à la minute près
      if (options?.trainConfirmReminderEnabled && !task.trainConfirmed && isTrainEvent(task)) {
        const fireAt = start - TRAIN_CONFIRM_HOURS * 3_600_000;
        if (inRange(fireAt)) {
          const when = new Date(start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
          reminders.push({
            id: `${id}|${date}|train`, kind: 'train', taskId: id, date, fireAt,
            title: 'Confirme ton TGV Max',
            body: `${task.title} · ${when} à ${task.startTime}. La confirmation est ouverte.`,
            url: '/',
            subject: task.title,
          });
        }
      }

      if (options?.overdueRemindersEnabled && task.source !== 'calendar_ics') {
        const fireAt = start + (task.durationMinutes + LATE_DELAY_MINUTES) * 60_000;
        if (inRange(fireAt)) {
          reminders.push({
            id: `${id}|${date}|late`, kind: 'late', taskId: id, date, fireAt,
            title: `« ${task.title} » : c'est fait ?`,
            body: 'Coche-la si tu as fini, sinon replanifie-la en un geste.',
            url: '/',
            subject: task.title,
          });
        }
      }
    }

    // Plan du matin : uniquement les jours où quelque chose est prévu
    if (options?.morningPlanEnabled && options.morningPlanTime && dayTasks.length > 0) {
      const fireAt = atTime(day, options.morningPlanTime);
      if (inRange(fireAt)) {
        const timed = dayTasks
          .filter(t => t.startTime && !t.isAllDay)
          .sort((a, b) => a.startTime!.localeCompare(b.startTime!));
        const next = timed.find(t => timeToMinutes(t.startTime!) >= timeToMinutes(options.morningPlanTime!));
        reminders.push({
          id: `morning|${date}`, kind: 'morning', taskId: null, date, fireAt,
          title: `Ta journée : ${plural(dayTasks.length, 'tâche')}`,
          body: next
            ? `Pour commencer : ${next.title} à ${next.startTime}.`
            : 'Ouvre ton agenda pour voir ta journée.',
          url: '/',
        });
      }
    }

    // Rappel du soir : seulement s'il reste des tâches non cochées ce jour-là
    if (options?.rescheduleReminderTime) {
      const fireAt = atTime(day, options.rescheduleReminderTime);
      const eveningMinutes = timeToMinutes(options.rescheduleReminderTime);
      const pending = dayTasks.filter(t =>
        !t.completed && t.recurrence === 'none' &&
        (!t.startTime || t.isAllDay || timeToMinutes(t.startTime) < eveningMinutes)
      );
      if (pending.length > 0 && inRange(fireAt)) {
        reminders.push({
          id: `evening|${date}`, kind: 'evening', taskId: null, date, fireAt,
          title: 'Fais le point sur ta journée',
          body: `${plural(pending.length, 'tâche')} pas encore cochée${pending.length > 1 ? 's' : ''}. Replanifie-les en un geste.`,
          url: RESCHEDULE_URL,
        });
      }
    }
  }

  return reminders.sort((a, b) => a.fireAt - b.fireAt);
}

/**
 * Tâches à replanifier : jours passés, ou aujourd'hui quand l'heure de fin est
 * dépassée. Partagé par la bannière de l'agenda et l'écran Replanifier.
 */
/** Séance de sport manquée déjà replanifiée un autre jour (une tâche « rattrape » ce jour-là) */
export function replannedElsewhere(task: TaskItem, tasks: TaskItem[]): boolean {
  if (!task.date || !isSportTask(task)) return false;
  return tasks.some(o => o.id !== task.id && o.sportFor === task.date && !!o.date && o.date !== task.date);
}

export function isOverdue(
  task: TaskItem,
  now: Date,
  settings: Pick<AppSettings, 'includeRecurringInReschedule' | 'includeAllDayInReschedule'>
): boolean {
  if (task.completed || !task.date || task.source === 'calendar_ics') return false;
  if (!settings.includeRecurringInReschedule && task.recurrence !== 'none') return false;
  if (!settings.includeAllDayInReschedule && task.isAllDay) return false;
  const today = toLocalDateStr(now);
  if (task.date < today) return true;
  if (task.date > today || task.recurrence !== 'none' || !task.startTime || task.isAllDay) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return timeToMinutes(task.startTime) + task.durationMinutes <= nowMinutes;
}
