// Modèles de tâches : création à partir d'une tâche, brouillon prêt à planifier, statistiques.
import { differenceInCalendarWeeks, parseISO, startOfWeek } from 'date-fns';
import type { TaskDraft, TaskItem, TaskTemplate } from '@/types';
import { generateId } from './dateUtils';

export const DEFAULT_TEMPLATES: TaskTemplate[] = [
  { id: 't-qcm', title: 'Réviser mes QCM', categoryId: 'etudes', color: '#A78BFA', icon: 'CircleHelp', durationMinutes: 60, subtasks: [], energyLevel: 2 },
  { id: 't-dej', title: 'Déjeuner', categoryId: 'perso', color: '#F59E0B', icon: 'Utensils', durationMinutes: 45, subtasks: [], energyLevel: 0 },
  { id: 't-machine', title: 'Faire une machine', categoryId: 'maison', color: '#EAB308', icon: 'WashingMachine', durationMinutes: 15, subtasks: ['Lancer la machine', 'Étendre le linge'], energyLevel: 1 },
];

export function templateFromTask(task: TaskItem): TaskTemplate {
  return {
    id: `t-${generateId()}`,
    title: task.title,
    categoryId: task.categoryId,
    color: task.color,
    icon: task.icon,
    durationMinutes: task.isAllDay ? 60 : task.durationMinutes,
    subtasks: task.subtasks.map(s => s.title),
    energyLevel: task.energyLevel,
    notes: task.notes || undefined,
  };
}

/** Champs d'un brouillon de tâche remplis à partir du modèle */
export function draftFromTemplate(tpl: TaskTemplate): Partial<TaskDraft> {
  return {
    title: tpl.title,
    notes: tpl.notes ?? '',
    color: tpl.color,
    icon: tpl.icon,
    categoryId: tpl.categoryId,
    durationMinutes: tpl.durationMinutes,
    energyLevel: tpl.energyLevel,
    subtasks: tpl.subtasks.map(title => ({ id: generateId(), title, completed: false })),
    templateId: tpl.id,
  };
}

export interface TemplateStats {
  /** Nombre de fois faite */
  done: number;
  /** Fois planifiée (faite ou non) */
  planned: number;
  /** Minutes passées en mode Focus */
  focusMinutes: number;
  /** Minutes prévues pour les fois faites */
  plannedMinutes: number;
  /** Fois faite par semaine, de la plus ancienne à celle-ci (4 semaines) */
  perWeek: number[];
  lastDone: string | null;
}

export function templateStats(tpl: TaskTemplate, tasks: TaskItem[], today = new Date()): TemplateStats {
  const mine = tasks.filter(t => t.templateId === tpl.id);
  const doneDates: string[] = [];
  let planned = 0, focusMinutes = 0, plannedMinutes = 0;
  for (const t of mine) {
    if (t.recurrence !== 'none') {
      doneDates.push(...(t.completedDates ?? []));
      planned += (t.completedDates ?? []).length;
    } else if (t.date) {
      planned++;
      if (t.completed) doneDates.push(t.date);
    }
    for (const f of t.focusSessions ?? []) focusMinutes += f.actualMinutes;
  }
  for (const t of mine) {
    const n = t.recurrence !== 'none' ? (t.completedDates ?? []).length : t.completed ? 1 : 0;
    plannedMinutes += n * t.durationMinutes;
  }
  const monday = startOfWeek(today, { weekStartsOn: 1 });
  const perWeek = [0, 0, 0, 0];
  for (const d of doneDates) {
    const w = differenceInCalendarWeeks(monday, parseISO(d), { weekStartsOn: 1 });
    if (w >= 0 && w < 4) perWeek[3 - w]++;
  }
  return {
    done: doneDates.length, planned, focusMinutes: Math.round(focusMinutes), plannedMinutes, perWeek,
    lastDone: doneDates.sort()[doneDates.length - 1] ?? null,
  };
}
