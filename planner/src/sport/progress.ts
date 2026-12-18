// Statistiques par exercice : historique séance par séance, courbes par semaine/mois/année,
// records et progrès (comparaison avec la séance précédente du même exercice).
import { format, parseISO, startOfWeek } from 'date-fns';
import { fr } from 'date-fns/locale';
import { workoutDate, type HevyExercise, type HevyTemplate, type HevyWorkout } from './hevy';

export type ExCategory = 'run' | 'street' | 'gym' | 'bike';
export type ExKind = 'reps' | 'weight' | 'duration' | 'run' | 'bike';

export const CATEGORY_LABEL: Record<ExCategory, string> = { run: 'Course à pied', street: 'Street workout', gym: 'Salle de sport', bike: 'Vélo' };

export const MUSCLE_GROUPS: Record<string, string> = {
  biceps: 'Bras', triceps: 'Bras', forearms: 'Bras',
  lats: 'Dos', upper_back: 'Dos', lower_back: 'Dos', traps: 'Dos',
  abdominals: 'Tronc', obliques: 'Tronc',
  chest: 'Pectoraux', shoulders: 'Épaules', neck: 'Épaules',
  quadriceps: 'Jambes', hamstrings: 'Jambes', glutes: 'Jambes', calves: 'Jambes', adductors: 'Jambes', abductors: 'Jambes',
  cardio: 'Cardio', full_body: 'Corps entier',
};

export interface Metric {
  id: string;
  label: string;
  /** Mise en forme d'une valeur */
  fmt: (v: number) => string;
  /** Plus haut = mieux, ou plus bas = mieux (allure) */
  better: 'up' | 'down';
  /** Regroupement par semaine/mois/année */
  agg: 'sum' | 'max' | 'avg' | 'min';
}

const n0 = (v: number) => Math.round(v).toLocaleString('fr-FR');
const km = (v: number) => `${(Math.round(v * 100) / 100).toLocaleString('fr-FR')} km`;
const sec = (v: number) => { const m = Math.floor(v / 60), s = Math.round(v % 60); return m ? `${m} min ${String(s).padStart(2, '0')}` : `${s} s`; };
const pace = (v: number) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')} /km`;
const minutes = (v: number) => (v >= 60 ? `${Math.floor(v / 60)} h ${String(Math.round(v % 60)).padStart(2, '0')}` : `${Math.round(v)} min`);

export const METRICS: Record<ExKind, Metric[]> = {
  reps: [
    { id: 'totalReps', label: 'Réps par séance', fmt: n0, better: 'up', agg: 'max' },
    { id: 'maxReps', label: 'Réps max (1 série)', fmt: n0, better: 'up', agg: 'max' },
    { id: 'sets', label: 'Séries par séance', fmt: n0, better: 'up', agg: 'max' },
  ],
  weight: [
    { id: 'volume', label: 'Charge totale / séance', fmt: v => `${n0(v)} kg`, better: 'up', agg: 'max' },
    { id: 'maxWeight', label: 'Poids max (1 série)', fmt: v => `${n0(v)} kg`, better: 'up', agg: 'max' },
    { id: 'maxReps', label: 'Réps max (1 série)', fmt: n0, better: 'up', agg: 'max' },
    { id: 'totalReps', label: 'Réps par séance', fmt: n0, better: 'up', agg: 'max' },
  ],
  duration: [
    { id: 'totalDuration', label: 'Durée totale / séance', fmt: sec, better: 'up', agg: 'max' },
    { id: 'maxDuration', label: 'Meilleure série', fmt: sec, better: 'up', agg: 'max' },
  ],
  run: [
    { id: 'distance', label: 'Distance', fmt: km, better: 'up', agg: 'sum' },
    { id: 'pace', label: 'Allure moyenne', fmt: pace, better: 'down', agg: 'avg' },
    { id: 'duration', label: 'Temps de course', fmt: minutes, better: 'up', agg: 'sum' },
    { id: 'avgHr', label: 'FC moyenne', fmt: v => `${n0(v)} bpm`, better: 'down', agg: 'avg' },
    { id: 'load', label: "Charge d'entraînement", fmt: n0, better: 'up', agg: 'sum' },
  ],
  bike: [
    { id: 'distance', label: 'Distance', fmt: km, better: 'up', agg: 'sum' },
    { id: 'speed', label: 'Vitesse moyenne', fmt: v => `${v.toFixed(1)} km/h`, better: 'up', agg: 'avg' },
    { id: 'duration', label: 'Temps', fmt: minutes, better: 'up', agg: 'sum' },
  ],
};

/** Mesure principale d'un type d'exercice (badge de tendance, messages) */
export const MAIN_METRIC: Record<ExKind, string> = { reps: 'totalReps', weight: 'volume', duration: 'totalDuration', run: 'pace', bike: 'distance' };

export interface ExPoint { date: string; start: string; workoutId: string; values: Record<string, number> }
export interface ExerciseInfo {
  key: string; title: string; category: ExCategory; kind: ExKind; muscle: string | null; points: ExPoint[];
  /** Image de l'exercice fournie par Hevy */
  thumb?: string | null;
}

function kindOf(e: HevyExercise, t?: HevyTemplate): ExKind {
  const work = e.sets.filter(s => s.type !== 'warmup');
  const type = t?.type ?? '';
  if (/duration/.test(type) && !/distance/.test(type)) return 'duration';
  if (/weight/.test(type) && !/bodyweight/.test(type) && work.some(s => (s.weight_kg ?? 0) > 0)) return 'weight';
  if (!type) {
    if (work.some(s => (s.weight_kg ?? 0) > 0)) return 'weight';
    if (work.every(s => !s.reps && s.duration_seconds)) return 'duration';
  }
  return 'reps';
}

function exerciseValues(e: HevyExercise, kind: ExKind): Record<string, number> {
  const work = e.sets.filter(s => s.type !== 'warmup');
  const reps = work.map(s => s.reps ?? 0);
  if (kind === 'duration') {
    const d = work.map(s => s.duration_seconds ?? 0);
    return { totalDuration: d.reduce((a, b) => a + b, 0), maxDuration: Math.max(0, ...d) };
  }
  const v: Record<string, number> = { totalReps: reps.reduce((a, b) => a + b, 0), maxReps: Math.max(0, ...reps), sets: work.length };
  if (kind === 'weight') {
    v.volume = work.reduce((a, s) => a + (s.weight_kg ?? 0) * (s.reps ?? 0), 0);
    v.maxWeight = Math.max(0, ...work.map(s => s.weight_kg ?? 0));
  }
  return v;
}

/** Tous les exercices pratiqués, avec leur historique (du plus ancien au plus récent) */
export function buildExercises(workouts: HevyWorkout[], templates: Record<string, HevyTemplate>): ExerciseInfo[] {
  const map = new Map<string, ExerciseInfo>();
  const sorted = [...workouts].sort((a, b) => a.start_time.localeCompare(b.start_time));
  for (const w of sorted) {
    const date = workoutDate(w);
    if (w.garmin) {
      const g = w.garmin;
      const isRun = /run|trail|treadmill/.test(g.type);
      const isBike = /cycl|bik|ride/.test(g.type);
      if (!(isRun || isBike) || !g.distance) continue;
      const key = isRun ? 'run' : 'bike';
      const info = map.get(key) ?? { key, title: isRun ? 'Course à pied' : 'Vélo', category: key as ExCategory, kind: key as ExKind, muscle: null, points: [] };
      const values: Record<string, number> = { distance: g.distance / 1000, duration: g.duration / 60 };
      if (isRun && g.distance >= 500) values.pace = g.duration / (g.distance / 1000);
      if (isBike && g.duration) values.speed = (g.distance / 1000) / (g.duration / 3600);
      if (g.avgHr) values.avgHr = g.avgHr;
      if (g.trainingLoad) values.load = g.trainingLoad;
      info.points.push({ date, start: w.start_time, workoutId: w.id, values });
      map.set(key, info);
      continue;
    }
    for (const e of w.exercises) {
      if (!e.sets.some(s => s.type !== 'warmup')) continue;
      const t = templates[e.exercise_template_id];
      const kind = kindOf(e, t);
      const key = e.exercise_template_id || e.title;
      const info = map.get(key) ?? {
        key, title: e.title, kind, category: (kind === 'weight' ? 'gym' : 'street') as ExCategory,
        muscle: t?.primary ? MUSCLE_GROUPS[t.primary] ?? 'Autre' : null, points: [], thumb: t?.thumb ?? null,
      };
      info.title = e.title;
      info.points.push({ date, start: w.start_time, workoutId: w.id, values: exerciseValues(e, info.kind) });
      map.set(key, info);
    }
  }
  return [...map.values()].sort((a, b) => b.points.length - a.points.length);
}

const isBetter = (m: Metric, a: number, b: number) => (m.better === 'up' ? a > b : a < b);

export interface Trend { metric: Metric; last: number; prev: number; delta: number; better: boolean }

/** Dernière séance comparée à la précédente, pour la mesure principale */
export function trendOf(ex: ExerciseInfo): Trend | null {
  const metric = METRICS[ex.kind].find(m => m.id === MAIN_METRIC[ex.kind]);
  const pts = ex.points.filter(p => metric && p.values[metric.id] !== undefined);
  if (!metric || pts.length < 2) return null;
  const last = pts[pts.length - 1].values[metric.id];
  const prev = pts[pts.length - 2].values[metric.id];
  if (last === prev) return null;
  return { metric, last, prev, delta: last - prev, better: isBetter(metric, last, prev) };
}

export function formatDelta(t: Trend) {
  const sign = t.delta > 0 ? '+' : '−';
  const abs = Math.abs(t.delta);
  if (t.metric.id === 'pace') return `${sign}${Math.round(abs)} s/km`;
  if (t.metric.id === 'totalDuration' || t.metric.id === 'maxDuration') return `${sign}${Math.round(abs)} s`;
  if (t.metric.id === 'volume' || t.metric.id === 'maxWeight') return `${sign}${Math.round(abs).toLocaleString('fr-FR')} kg`;
  if (t.metric.id === 'distance') return `${sign}${(Math.round(abs * 10) / 10).toLocaleString('fr-FR')} km`;
  return `${sign}${Math.round(abs)} réps`;
}

/** Mesures améliorées par la dernière séance (par rapport à la précédente) */
export function improvedMetrics(ex: ExerciseInfo): string[] {
  const pts = ex.points;
  if (pts.length < 2) return [];
  const last = pts[pts.length - 1], prev = pts[pts.length - 2];
  return METRICS[ex.kind].filter(m => last.values[m.id] !== undefined && prev.values[m.id] !== undefined
    && isBetter(m, last.values[m.id], prev.values[m.id])).map(m => m.id);
}

export interface Record_ { metric: Metric; value: number; date: string }

export function records(ex: ExerciseInfo): Record_[] {
  const out: Record_[] = [];
  for (const m of METRICS[ex.kind]) {
    let best: ExPoint | null = null;
    for (const p of ex.points) {
      const v = p.values[m.id];
      if (v === undefined || v <= 0) continue;
      if (!best || isBetter(m, v, best.values[m.id])) best = p;
    }
    if (best) out.push({ metric: m, value: best.values[m.id], date: best.date });
  }
  return out;
}

export type Period = 'session' | 'week' | 'month' | 'year';

/** Valeurs regroupées par période (12 semaines, 12 mois, ou par année) */
export function buckets(ex: ExerciseInfo, metric: Metric, period: Period, today: string) {
  // Séance par séance : les 16 dernières où la mesure existe
  if (period === 'session') {
    return ex.points.filter(p => p.values[metric.id] !== undefined).slice(-16)
      .map(p => ({ key: p.workoutId, label: format(parseISO(p.date), 'd/MM'), value: p.values[metric.id] as number | null, date: p.date }));
  }
  const keyOf = (d: string) => period === 'week'
    ? format(startOfWeek(parseISO(d), { weekStartsOn: 1 }), 'yyyy-MM-dd')
    : period === 'month' ? d.slice(0, 7) : d.slice(0, 4);
  const keys: string[] = [];
  const t = parseISO(today);
  if (period === 'week') for (let i = 11; i >= 0; i--) keys.push(format(startOfWeek(new Date(t.getTime() - i * 7 * 86_400_000), { weekStartsOn: 1 }), 'yyyy-MM-dd'));
  else if (period === 'month') for (let i = 11; i >= 0; i--) keys.push(format(new Date(t.getFullYear(), t.getMonth() - i, 1), 'yyyy-MM'));
  else {
    const first = ex.points[0]?.date.slice(0, 4) ?? today.slice(0, 4);
    for (let y = Math.min(Number(first), t.getFullYear() - 2); y <= t.getFullYear(); y++) keys.push(String(y));
  }
  const groups = new Map<string, number[]>();
  for (const p of ex.points) {
    const v = p.values[metric.id];
    if (v === undefined) continue;
    const k = keyOf(p.date);
    groups.set(k, [...(groups.get(k) ?? []), v]);
  }
  return keys.map(k => {
    const vals = groups.get(k);
    let value: number | null = null;
    if (vals?.length) {
      value = metric.agg === 'sum' ? vals.reduce((a, b) => a + b, 0)
        : metric.agg === 'max' ? Math.max(...vals)
        : metric.agg === 'min' ? Math.min(...vals)
        : vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    const label = period === 'week' ? format(parseISO(k), 'd/MM')
      : period === 'month' ? format(parseISO(`${k}-01`), 'MMM', { locale: fr }).replace('.', '') : k;
    return { key: k, label, value, date: undefined as string | undefined };
  });
}

/** Message de progrès pour une séance donnée (null si rien ne s'est amélioré) */
export function progressMessages(exercises: ExerciseInfo[], workoutId: string) {
  const out: { exerciseKey: string; text: string }[] = [];
  for (const ex of exercises) {
    const idx = ex.points.findIndex(p => p.workoutId === workoutId);
    if (idx < 1) continue;
    const metric = METRICS[ex.kind].find(m => m.id === MAIN_METRIC[ex.kind])!;
    const cur = ex.points[idx].values[metric.id], prev = ex.points[idx - 1].values[metric.id];
    if (cur === undefined || prev === undefined || !isBetter(metric, cur, prev)) continue;
    const t: Trend = { metric, last: cur, prev, delta: cur - prev, better: true };
    out.push({ exerciseKey: ex.key, text: `Tu viens d'améliorer ${ex.title} : ${metric.label.toLowerCase()} ${metric.fmt(cur)} (${formatDelta(t)}).` });
  }
  return out;
}
