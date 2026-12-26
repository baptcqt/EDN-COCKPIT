// Temps de travail : temps d'une tâche, part faite aujourd'hui, total du jour. Fonctions pures, sans page ni réseau.
export const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

const sameDay = (iso, day) => dayKey(iso) === day;

// Ajoute (ou retire, si ms < 0) du temps à une tâche. t.today retient la part faite dans la journée,
// pour la compter dans le total du jour sans attendre « Terminé ».
export function addTaskTime(t, ms, now = new Date()) {
  const day = dayKey(now);
  const before = t.today?.day === day ? t.today.ms : 0;
  t.timeMs = Math.max(0, (t.timeMs || 0) + ms);
  t.today = { day, ms: Math.min(t.timeMs, Math.max(0, before + ms)) };
}

// Total d'une journée : sessions terminées ce jour-là + part du jour des tâches pas encore finies
// (une tâche finie est déjà comptée par sa session).
export function workedOn(day, sessions, tasks) {
  let ms = 0;
  for (const s of sessions) if (sameDay(s.end, day)) ms += s.activeMs || 0;
  for (const t of tasks) if (t.status !== 'done' && t.today?.day === day) ms += t.today.ms;
  return ms;
}

// Corrige le temps d'une tâche faite : sa session (donc les statistiques du jour où elle a été finie) suit.
export function addDoneTime(t, session, ms) {
  session.activeMs = Math.max(0, (session.activeMs || 0) + ms);
  session.start = new Date(new Date(session.end).getTime() - session.activeMs).toISOString();
  t.timeMs = session.activeMs;
  if (t.today) t.today.ms = Math.min(t.today.day === dayKey(session.end) ? Math.max(0, t.today.ms + ms) : t.today.ms, t.timeMs);
}

const isFreeOn = (s, day) => !s.taskId && s.kind === 'libre' && sameDay(s.end, day);

export const freeOn = (day, sessions) => sessions.filter((s) => isFreeOn(s, day)).reduce((a, s) => a + (s.activeMs || 0), 0);

// Retire jusqu'à ms des sessions libres d'une journée, la plus récente d'abord. Rend les sessions restantes ;
// un reste de moins d'une minute est abandonné, comme au Stop du chrono libre.
export function takeFree(day, sessions, ms) {
  const free = sessions.filter((s) => isFreeOn(s, day)).sort((a, b) => b.end.localeCompare(a.end));
  const drop = new Set();
  for (const s of free) {
    if (ms <= 0) break;
    const cut = Math.min(ms, s.activeMs || 0);
    ms -= cut;
    s.activeMs = (s.activeMs || 0) - cut;
    s.start = new Date(new Date(s.end).getTime() - s.activeMs).toISOString();
    if (s.activeMs < 60000) drop.add(s);
  }
  return sessions.filter((s) => !drop.has(s));
}
