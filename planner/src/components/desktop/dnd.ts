// Version bureau : glisser-déposer à la souris (Boîte → Agenda, ou une tâche d'un créneau à un autre)
import type { DragEvent } from 'react';

export const DND_TYPE = 'application/x-planner-task';

export function startTaskDrag(e: DragEvent, taskId: string) {
  e.dataTransfer.setData(DND_TYPE, taskId);
  e.dataTransfer.setData('text/plain', taskId);
  e.dataTransfer.effectAllowed = 'move';
}

export function isTaskDrag(e: DragEvent) {
  return Array.from(e.dataTransfer.types).includes(DND_TYPE);
}

export function draggedTaskId(e: DragEvent) {
  return e.dataTransfer.getData(DND_TYPE) || null;
}

/** Tâche déplaçable : créée par l'utilisateur, non récurrente (les occurrences se déplacent depuis leur fiche) */
export const canMove = (t: { recurrence: string; feedId?: string; source: string; id: string }) =>
  t.recurrence === 'none' && !t.feedId && t.source !== 'calendar_ics' && !t.id.includes('__');
