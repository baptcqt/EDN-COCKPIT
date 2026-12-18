// Actions partagées de l'onglet Sport (planifier une séance, ouvrir Hevy)
import { sportCategory } from '@/lib/categories';
import { useAppStore } from '@/store/useAppStore';
import { toLocalDateStr } from '@/lib/dateUtils';
import type { Session } from '@/sport/plan';
import { sportMeta, type SportType } from '@/sport/icons';

export const TASK_ICON: Record<SportType, string> = {
  street: 'Dumbbell', gym: 'Dumbbell', run: 'Footprints', bike: 'Bike', swim: 'Waves',
  yoga: 'PersonStanding', hike: 'MountainSnow', climb: 'Mountain', team: 'Volleyball', other: 'Activity',
};

/** Ouvre le planificateur de tâches habituel, pré-rempli pour cette séance */
export function planSession(s: Session) {
  const store = useAppStore.getState();
  const meta = sportMeta(s.type);
  const P = s.plannedDate;
  const task = s.task;
  if (task && (s.state !== 'missed' || (task.sportFor === P && task.date !== P))) {
    store.openEditModal(task);
    return;
  }
  // Séance manquée qui avait sa tâche ce jour-là : on déplace la tâche (pas de doublon)
  if (task && s.state === 'missed' && task.recurrence === 'none' && task.date === P && !task.completed) {
    store.openEditModal(task, { date: toLocalDateStr(), startTime: null, isAllDay: false, sportFor: P ?? undefined });
    return;
  }
  const cat = sportCategory(store.settings.categories);
  store.openCreateModal({
    ...(cat ? { color: cat.color, categoryId: cat.id } : {}),
    title: task?.title ?? meta.title,
    icon: TASK_ICON[s.type],
    date: s.state === 'missed' ? toLocalDateStr() : P,
    startTime: task?.startTime ?? null,
    durationMinutes: task?.durationMinutes ?? 60,
    sportFor: P ?? undefined,
  });
}

/** Ouvre l'app Hevy (ou son site si l'app ne répond pas) */
export function openHevy() {
  const t = window.setTimeout(() => {
    if (document.visibilityState === 'visible') window.open('https://hevy.com', '_blank');
  }, 1200);
  window.addEventListener('pagehide', () => window.clearTimeout(t), { once: true });
  window.location.href = 'hevy://';
}

export const GARMIN_CONNECT_URL = 'https://connect.garmin.com/modern/';

/** Ouvre Garmin Connect (l'app si elle est installée, sinon le site) pour forcer la synchro de la montre */
export function openGarminConnect() {
  window.open(GARMIN_CONNECT_URL, '_blank', 'noopener');
}
