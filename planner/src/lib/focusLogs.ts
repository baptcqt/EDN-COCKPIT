// Journal du temps réellement travaillé en mode Focus (table Dexie « focusLogs »).
// - Une ligne par session : le temps compté est uniquement celui des phases de travail
//   (respiration, choix de durée et pauses exclus), calculé à partir des horodatages.
// - Résistant aux rechargements : la session en cours est écrite au démarrage, à chaque pause /
//   reprise et toutes les 15 s ; au lancement de l'app, les sessions restées ouvertes sont closes.
// - Le titre de la tâche et le nom de sa catégorie sont figés au moment de la session.
// - Une session de moins de 60 s est supprimée à sa clôture.
// Indépendant des focusSessions des tâches (qui servent aux estimations et aux modèles).
import { create } from 'zustand';
import { db } from './db';
import { generateId } from './dateUtils';
import { usePrefs } from './prefs';
import type { TaskItem } from '@/types';

export type FocusLogStatus = 'running' | 'paused' | 'finished' | 'cancelled' | 'interrupted';

export interface FocusLog {
  id: string;
  taskId: string;
  /** Date de l'occurrence travaillée (AAAA-MM-JJ) */
  occurrenceDate: string;
  /** Titre et catégorie figés au moment de la session */
  taskTitle: string;
  categoryName: string | null;
  plannedMinutes: number;
  /** Début de la première phase de travail (ISO) */
  startedAt: string;
  /** Clôture de la session (ISO), null tant qu'elle est ouverte */
  endedAt: string | null;
  /** Temps réellement travaillé, en secondes, hors pauses */
  activeSeconds: number;
  status: FocusLogStatus;
  /** Début de la phase de travail en cours (ms), null en pause ou après clôture */
  segmentStart: number | null;
  /** Dernier signe de vie de l'app pendant une phase de travail (ms) */
  lastSeenAt: number;
}

export const MIN_LOG_SECONDS = 60;
const keyOf = (taskId: string, date: string) => `${taskId}|${date}`;

/** Temps réel cumulé par tâche / occurrence, pour l'affichage */
export const useFocusTotals = create<{ totals: Record<string, number>; refresh: () => Promise<void> }>(set => ({
  totals: {},
  refresh: async () => {
    const logs = await db.focusLogs.toArray();
    const totals: Record<string, number> = {};
    for (const l of logs) if (l.endedAt) totals[keyOf(l.taskId, l.occurrenceDate)] = (totals[keyOf(l.taskId, l.occurrenceDate)] ?? 0) + l.activeSeconds;
    set({ totals });
  },
}));

export const focusSecondsFor = (totals: Record<string, number>, taskId: string, date: string) =>
  totals[keyOf(taskId.split('__')[0], date)] ?? 0;

/** Démarre une session au début de la phase de travail */
export async function startFocusLog(task: TaskItem, date: string, plannedMinutes: number, categoryName: string | null): Promise<string> {
  const now = Date.now();
  const log: FocusLog = {
    id: generateId(), taskId: task.id.split('__')[0], occurrenceDate: date, taskTitle: task.title, categoryName,
    plannedMinutes, startedAt: new Date(now).toISOString(), endedAt: null, activeSeconds: 0,
    status: 'running', segmentStart: now, lastSeenAt: now,
  };
  await db.focusLogs.add(log);
  return log.id;
}

/** Pause : la phase de travail s'arrête maintenant */
export async function pauseFocusLog(id: string) {
  const l = await db.focusLogs.get(id);
  if (!l || l.endedAt || l.segmentStart === null) return;
  const now = Date.now();
  await db.focusLogs.update(id, { activeSeconds: l.activeSeconds + Math.max(0, (now - l.segmentStart) / 1000), segmentStart: null, status: 'paused', lastSeenAt: now });
}

export async function resumeFocusLog(id: string) {
  const l = await db.focusLogs.get(id);
  if (!l || l.endedAt || l.segmentStart !== null) return;
  const now = Date.now();
  await db.focusLogs.update(id, { segmentStart: now, status: 'running', lastSeenAt: now });
}

/** Signe de vie pendant le travail (sert à clore une session si l'app est fermée) */
export async function heartbeatFocusLog(id: string) {
  await db.focusLogs.update(id, { lastSeenAt: Date.now() });
}

/** Clôt une session ; moins de 60 s de travail → la ligne est supprimée */
export async function closeFocusLog(id: string, status: Exclude<FocusLogStatus, 'running' | 'paused'>, at = Date.now()) {
  const l = await db.focusLogs.get(id);
  if (!l || l.endedAt) return;
  const active = Math.round(l.activeSeconds + (l.segmentStart !== null ? Math.max(0, (at - l.segmentStart) / 1000) : 0));
  if (active < MIN_LOG_SECONDS) await db.focusLogs.delete(id);
  else {
    await db.focusLogs.update(id, { activeSeconds: active, endedAt: new Date(at).toISOString(), segmentStart: null, status });
    await publishWeek(weekOf(l.occurrenceDate));
  }
  await useFocusTotals.getState().refresh();
}

/** Au lancement : les sessions restées ouvertes (app fermée, rechargée) sont closes.
 *  En travail : jusqu'au dernier signe de vie ; en pause : au début de la pause. */
export async function recoverFocusLogs() {
  const open = (await db.focusLogs.toArray()).filter(l => !l.endedAt);
  for (const l of open) await closeFocusLog(l.id, 'interrupted', l.segmentStart !== null ? l.lastSeenAt : Date.now());
  await applyRemoteFocusLogs();
  await useFocusTotals.getState().refresh();
}

// ── Synchro entre appareils (code de synchro) ───────────────────────────────
// Les sessions closes passent par le canal « prefs » déjà existant (aucune fonction
// serveur en plus) : un élément par semaine, « focus:<lundi> », sous la limite de 20 000 caractères.
// Une requête par session terminée ; les pauses et signes de vie restent locaux.

const FOCUS_PREFIX = 'focus:';
type CompactLog = [id: string, taskId: string, date: string, title: string, cat: string | null,
  planned: number, startedAt: string, endedAt: string, seconds: number, status: FocusLogStatus];

/** Lundi de la semaine d'une date AAAA-MM-JJ */
export function weekOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

const compact = (l: FocusLog): CompactLog => [l.id, l.taskId, l.occurrenceDate, l.taskTitle, l.categoryName,
  l.plannedMinutes, l.startedAt, l.endedAt!, l.activeSeconds, l.status];
const expand = (c: CompactLog): FocusLog => ({ id: c[0], taskId: c[1], occurrenceDate: c[2], taskTitle: c[3], categoryName: c[4],
  plannedMinutes: c[5], startedAt: c[6], endedAt: c[7], activeSeconds: c[8], status: c[9], segmentStart: null, lastSeenAt: Date.parse(c[7]) });

const weekLogsLocal = async (week: string) => {
  const end = new Date(`${week}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 7);
  return (await db.focusLogs.where('occurrenceDate').between(week, end.toISOString().slice(0, 10), true, false).toArray())
    .filter(l => l.endedAt);
};
const remoteWeek = (week: string) => (usePrefs.getState().items[FOCUS_PREFIX + week]?.data as CompactLog[] | undefined) ?? [];

/** Publie la semaine : sessions locales + celles déjà reçues des autres appareils */
async function publishWeek(week: string, replace = false) {
  const byId = new Map<string, CompactLog>();
  if (!replace) for (const c of remoteWeek(week)) byId.set(c[0], c);
  for (const l of await weekLogsLocal(week)) byId.set(l.id, compact(l));
  usePrefs.getState().put(FOCUS_PREFIX + week, [...byId.values()].sort((a, b) => a[6].localeCompare(b[6])));
}

/** Après un import ou une réinitialisation : le contenu local remplace celui des autres appareils */
export async function republishFocusLogs() {
  const weeks = new Set(Object.keys(usePrefs.getState().items).filter(k => k.startsWith(FOCUS_PREFIX)).map(k => k.slice(FOCUS_PREFIX.length)));
  for (const l of await db.focusLogs.toArray()) if (l.endedAt) weeks.add(weekOf(l.occurrenceDate));
  for (const w of weeks) await publishWeek(w, true);
}

/** Ajoute ici les sessions reçues des autres appareils (après une réinstallation, par exemple) */
export async function applyRemoteFocusLogs() {
  const items = usePrefs.getState().items;
  const known = new Set(await db.focusLogs.toCollection().primaryKeys());
  const incoming: FocusLog[] = [];
  for (const [k, v] of Object.entries(items)) {
    if (!k.startsWith(FOCUS_PREFIX) || !Array.isArray(v.data)) continue;
    for (const c of v.data as CompactLog[]) if (!known.has(c[0])) incoming.push(expand(c));
  }
  if (incoming.length) {
    await db.focusLogs.bulkPut(incoming);
    await useFocusTotals.getState().refresh();
  }
}

// Chaque fois que la synchro reçoit des données, on intègre les nouvelles sessions
let lastItems: unknown = null;
usePrefs.subscribe(st => {
  if (st.items === lastItems) return;
  lastItems = st.items;
  void applyRemoteFocusLogs().catch(() => { /* base indisponible */ });
});
