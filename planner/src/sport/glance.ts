// Tuiles « coup d'œil » de l'onglet Sport : 30 tuiles, rangées en 4 catégories.
// Chaque tuile dit sur quelle période elle porte (semaine affichée, mois, moyenne par nuit…).
import { parseISO } from 'date-fns';
import {
  Activity, AudioWaveform, BatteryMedium, BedDouble, Brain, CalendarCheck, CalendarDays, CalendarRange, Clock, Dumbbell,
  BedSingle, Flame, Footprints, Gauge, Heart, HeartPulse, History, Layers, Moon, Mountain, Repeat, Route, Scale, Target, Timer,
  TrendingUp, Trophy, Weight, Wind, Zap, type LucideIcon,
} from 'lucide-react';
import { formatMinutes, workoutDate, workoutStats, type HealthDay, type HevyWorkout } from './hevy';
import { flameRecord } from './plan';
import { avgOf, type Series } from './series';

export interface GlanceCtx {
  plan?: import('./plan').SportPlan;
  /** Activités de la semaine affichée (une par activité, même regroupées) */
  week: HevyWorkout[];
  all: HevyWorkout[];
  /** Séances faites (un regroupement compte pour une) et prévues, semaine affichée */
  sessionsDone: number;
  plannedCount: number;
  /** Séances (regroupées) depuis le début */
  unitsAll: HevyWorkout[];
  today: string;
  dates: string[];
  health: Record<string, HealthDay>;
  regularity: number | null;
}

export type GlanceGroup = 'general' | 'strength' | 'run' | 'recovery';
export const GROUPS: { id: GlanceGroup; label: string; color: string }[] = [
  { id: 'general', label: 'Général', color: '#0A84FF' },
  { id: 'strength', label: 'Street workout et salle', color: '#FF9F0A' },
  { id: 'run', label: 'Course', color: '#30D158' },
  { id: 'recovery', label: 'Sommeil et récupération', color: '#BF5AF2' },
];
export const groupColor = (g: GlanceGroup) => GROUPS.find(x => x.id === g)!.color;

export interface GlanceTile {
  id: string; label: string; group: GlanceGroup; Icon: LucideIcon;
  /** Période (texte sous la valeur) ; peut dépendre des données */
  period: string | ((c: GlanceCtx) => string);
  value: (c: GlanceCtx) => string;
  /** Historique affiché quand on touche la tuile */
  series?: Series;
  /** Fiche dédiée (sommeil), avec la mesure à montrer d'abord */
  detail?: { kind: 'sleep'; metric: SleepMetric };
}
export type SleepMetric = 'duration' | 'score' | 'bedtime';
export const periodOf = (t: GlanceTile, c: GlanceCtx) => (typeof t.period === 'string' ? t.period : t.period(c));

const NONE = '—';
const fr1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR');
const sum = (list: HevyWorkout[], f: (s: ReturnType<typeof workoutStats>) => number) =>
  list.reduce((acc, w) => acc + f(workoutStats(w)), 0);
const garminOf = (w: HevyWorkout) => w.garmin ?? w.watch;
const isRun = (w: HevyWorkout) => !!w.garmin && /run|trail|treadmill/.test(w.garmin.type);
const strength = (list: HevyWorkout[]) => list.filter(w => !w.garmin);
const runs = (list: HevyWorkout[]) => list.filter(isRun);
const km = (list: HevyWorkout[]) => list.reduce((a, w) => a + (w.garmin?.distance ?? 0), 0) / 1000;
const month = (c: GlanceCtx) => c.today.slice(0, 7);

function healthAvg(c: GlanceCtx, f: (h: HealthDay) => number | undefined) {
  const vals = c.dates.filter(d => d <= c.today).map(d => c.health[d] && f(c.health[d])).filter((v): v is number => typeof v === 'number' && v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}
function healthLast(c: GlanceCtx, f: (h: HealthDay) => number | undefined) {
  const d = Object.keys(c.health).sort().reverse().find(k => k <= c.today && (f(c.health[k]) ?? 0) > 0);
  return d ? f(c.health[d])! : null;
}
const int = (n: number) => Math.round(n).toLocaleString('fr-FR');
const minutesOf = (w: HevyWorkout) => workoutStats(w).minutes;
const avgOrNull = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
/** Heure de coucher en minutes après 18 h (pour faire des moyennes qui passent minuit) */
export const bedMinutes = (ms: number) => { const d = new Date(ms); return ((d.getHours() - 18 + 24) % 24) * 60 + d.getMinutes(); };
export const fmtBed = (v: number) => { const m = Math.round(v) + 18 * 60; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const hmShort = (sec: number) => (sec >= 3600 ? hm(sec) : `${Math.round(sec / 60)} min`);
export const hm = (sec: number) => { const m = Math.round(sec / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// Séries communes
const countSeries = (filter?: (w: HevyWorkout) => boolean): Series => ({ kind: 'workouts', units: !filter, filter, reduce: l => l.length, fmt: v => int(v), summary: 'total' });
const health = (get: (h: HealthDay) => number | undefined, fmt: (v: number) => string, extra: Partial<Series> = {}): Series =>
  ({ kind: 'health', reduce: avgOf(get), fmt, summary: 'avg', ...extra } as Series);
const bpm = (v: number) => `${Math.round(v)} bpm`;
const kmFmt = (v: number) => `${fr1(v)} km`;
const kcal = (v: number) => `${int(v)} kcal`;
const pace = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')} /km`;
const paceOf = (l: HevyWorkout[]) => { const d = km(l); return d ? l.reduce((a, w) => a + (w.garmin?.duration ?? 0), 0) / d : null; };

const DAY_FIELDS = {
  steps: { label: 'Pas', get: (h: HealthDay) => h.steps, fmt: int },
  distance: { label: 'Distance', get: (h: HealthDay) => h.distanceM, fmt: (v: number) => `${fr1(v / 1000)} km` },
  floors: { label: 'Étages', get: (h: HealthDay) => h.floors, fmt: int },
  active: { label: 'Calories actives', get: (h: HealthDay) => h.activeKcal, fmt: kcal },
  total: { label: 'Calories totales', get: (h: HealthDay) => h.totalKcal, fmt: kcal },
  intensity: { label: "Minutes d'intensité", get: (h: HealthDay) => h.intensityMin, fmt: (v: number) => `${Math.round(v)} min` },
  resting: { label: 'FC au repos', get: (h: HealthDay) => h.restingHr, fmt: bpm },
  minHr: { label: 'FC min', get: (h: HealthDay) => h.minHr, fmt: bpm },
  maxHr: { label: 'FC max', get: (h: HealthDay) => h.maxHr, fmt: bpm },
  bbHigh: { label: 'Body Battery max', get: (h: HealthDay) => h.bodyBattery, fmt: int },
  bbLow: { label: 'Body Battery min', get: (h: HealthDay) => h.bbLow, fmt: int },
  stress: { label: 'Stress moyen', get: (h: HealthDay) => h.stress, fmt: int },
  sleep: { label: 'Sommeil', get: (h: HealthDay) => h.sleepSec, fmt: hm },
  hrv: { label: 'VFC nocturne', get: (h: HealthDay) => h.hrv, fmt: (v: number) => `${Math.round(v)} ms` },
};

const lastNight = (c: GlanceCtx) => c.health[c.today];

export const GLANCE_TILES: GlanceTile[] = [
  // ---- Général ----
  { id: 'sessionsWeek', group: 'general', Icon: CalendarCheck, label: 'Séances', period: 'fait/prévu · sem.',
    value: c => (c.plannedCount ? `${c.sessionsDone}/${c.plannedCount}` : String(c.sessionsDone)), series: countSeries() },
  { id: 'durationWeek', group: 'general', Icon: Timer, label: 'Temps actif', period: 'semaine', value: c => formatMinutes(sum(c.week, s => s.minutes)),
    series: { kind: 'workouts', reduce: l => l.reduce((a, w) => a + minutesOf(w), 0) * 60, fmt: v => hmShort(v), summary: 'total', time: true } },
  { id: 'regularity', group: 'general', Icon: Target, label: 'Régularité', period: '4 dernières semaines',
    value: c => (c.regularity === null ? NONE : `${Math.round(c.regularity * 100)} %`) },
  { id: 'activeDays', group: 'general', Icon: CalendarDays, label: 'Jours actifs', period: 'semaine', value: c => `${new Set(c.week.map(workoutDate)).size}/7`,
    series: { kind: 'workouts', reduce: l => new Set(l.map(workoutDate)).size, fmt: v => `${int(v)} j`, summary: 'avg', spans: ['week', 'month'] } },
  { id: 'sessionsMonth', group: 'general', Icon: CalendarRange, label: 'Séances', period: 'mois en cours', value: c => String(c.unitsAll.filter(w => workoutDate(w).startsWith(month(c))).length), series: countSeries() },
  { id: 'sessionsTotal', group: 'general', Icon: History, label: 'Séances', period: 'depuis le début', value: c => String(c.unitsAll.length), series: countSeries() },
  { id: 'bestFlame', group: 'general', Icon: Flame, label: 'Flamme max', period: "semaines d'affilée", value: c => String(c.plan ? flameRecord(c.plan, c.unitsAll, c.today) : 0) },
  { id: 'lastSession', group: 'general', Icon: Clock, label: 'Dernière', period: 'séance', value: c => {
    const last = [...c.all].sort((a, b) => b.start_time.localeCompare(a.start_time))[0];
    if (!last) return NONE;
    const days = Math.round((parseISO(c.today).getTime() - parseISO(workoutDate(last)).getTime()) / 86_400_000);
    return days <= 0 ? "Aujourd'hui" : days === 1 ? 'Hier' : `${days} jours`;
  } },
  { id: 'loadWeek', group: 'general', Icon: TrendingUp, label: 'Charge', period: "d'entraînement · sem.", value: c => {
    const l = c.week.reduce((a, w) => a + (garminOf(w)?.trainingLoad ?? 0), 0);
    return l ? String(Math.round(l)) : NONE;
  }, series: { kind: 'workouts', reduce: l => l.reduce((a, w) => a + (garminOf(w)?.trainingLoad ?? 0), 0), fmt: int, summary: 'total' } },
  { id: 'caloriesWeek', group: 'general', Icon: Zap, label: 'Calories', period: 'sport · semaine', value: c => {
    const k = c.week.reduce((a, w) => a + (garminOf(w)?.calories ?? 0), 0);
    return k ? `${Math.round(k).toLocaleString('fr-FR')} kcal` : NONE;
  }, series: { kind: 'workouts', reduce: l => l.reduce((a, w) => a + (garminOf(w)?.calories ?? 0), 0), fmt: kcal, summary: 'total' } },
  { id: 'steps', group: 'general', Icon: Footprints, label: 'Pas', period: 'moyenne par jour', value: c => { const v = healthAvg(c, h => h.steps); return v ? Math.round(v).toLocaleString('fr-FR') : NONE; },
    series: health(h => h.steps, int, { related: [DAY_FIELDS.distance, DAY_FIELDS.floors, DAY_FIELDS.active, DAY_FIELDS.total, DAY_FIELDS.intensity] }) },
  { id: 'vo2max', group: 'general', Icon: Wind, label: 'VO2 max', period: 'dernière mesure', value: c => { const v = healthLast(c, h => h.vo2max); return v ? fr1(v) : NONE; },
    series: health(h => h.vo2max, fr1, { spans: ['week', 'month'] }) },
  { id: 'weight', group: 'general', Icon: Scale, label: 'Poids', period: 'dernière pesée', value: c => { const v = healthLast(c, h => h.weightKg); return v ? `${fr1(v)} kg` : NONE; },
    series: health(h => h.weightKg, v => `${fr1(v)} kg`) },
  // ---- Street workout et salle ----
  { id: 'strengthCount', group: 'strength', Icon: Dumbbell, label: 'Muscu', period: 'séances · semaine', value: c => String(strength(c.week).length), series: countSeries(w => !w.garmin) },
  { id: 'setsWeek', group: 'strength', Icon: Layers, label: 'Séries', period: 'semaine', value: c => String(sum(strength(c.week), s => s.sets)),
    series: { kind: 'workouts', filter: w => !w.garmin, reduce: l => sum(l, s => s.sets), fmt: int, summary: 'total' } },
  { id: 'repsWeek', group: 'strength', Icon: Repeat, label: 'Répétitions', period: 'semaine', value: c => sum(strength(c.week), s => s.reps).toLocaleString('fr-FR'),
    series: { kind: 'workouts', filter: w => !w.garmin, reduce: l => sum(l, s => s.reps), fmt: int, summary: 'total' } },
  { id: 'volumeWeek', group: 'strength', Icon: Weight, label: 'Volume', period: 'kg soulevés · sem.', value: c => {
    const v = sum(strength(c.week), s => s.volume);
    return v ? `${v.toLocaleString('fr-FR')} kg` : NONE;
  }, series: { kind: 'workouts', filter: w => !w.garmin, reduce: l => sum(l, s => s.volume), fmt: v => `${int(v)} kg`, summary: 'total' } },
  { id: 'strengthHr', group: 'strength', Icon: HeartPulse, label: 'FC en séance', period: 'moyenne · semaine', value: c => {
    const hr = strength(c.week).map(w => w.watch?.avgHr).filter((v): v is number => !!v);
    return hr.length ? `${Math.round(hr.reduce((a, b) => a + b, 0) / hr.length)} bpm` : NONE;
  }, series: { kind: 'workouts', filter: w => !w.garmin, reduce: l => avgOrNull(l.map(w => w.watch?.avgHr).filter((v): v is number => !!v)), fmt: bpm, summary: 'avg' } },
  // ---- Course ----
  { id: 'runKmWeek', group: 'run', Icon: Route, label: 'Km courus', period: 'semaine', value: c => `${fr1(km(runs(c.week)))} km`,
    series: { kind: 'workouts', filter: isRun, reduce: km, fmt: kmFmt, summary: 'total' } },
  { id: 'runKmMonth', group: 'run', Icon: CalendarRange, label: 'Km courus', period: 'mois en cours', value: c => `${fr1(km(runs(c.all.filter(w => workoutDate(w).startsWith(month(c))))))} km`,
    series: { kind: 'workouts', filter: isRun, reduce: km, fmt: kmFmt, summary: 'total' } },
  { id: 'runCountWeek', group: 'run', Icon: Activity, label: 'Sorties', period: 'semaine', value: c => String(runs(c.week).length), series: countSeries(isRun) },
  { id: 'paceWeek', group: 'run', Icon: Gauge, label: 'Allure', period: 'moyenne · semaine', value: c => { const p = paceOf(runs(c.week)); return p ? pace(p) : NONE; },
    series: { kind: 'workouts', filter: isRun, reduce: paceOf, fmt: pace, summary: 'avg', lowerIsBetter: true, time: true } },
  { id: 'longestRun', group: 'run', Icon: Trophy, label: 'Sortie max', period: 'depuis le début', value: c => {
    const m = Math.max(0, ...runs(c.all).map(w => w.garmin?.distance ?? 0));
    return m ? `${fr1(m / 1000)} km` : NONE;
  }, series: { kind: 'workouts', filter: isRun, reduce: l => (l.length ? Math.max(...l.map(w => w.garmin?.distance ?? 0)) / 1000 : null), fmt: kmFmt, summary: 'avg' } },
  { id: 'elevationWeek', group: 'run', Icon: Mountain, label: 'Dénivelé +', period: 'semaine', value: c => `${Math.round(runs(c.week).reduce((a, w) => a + (w.garmin?.elevationGain ?? 0), 0))} m`,
    series: { kind: 'workouts', filter: isRun, reduce: l => l.reduce((a, w) => a + (w.garmin?.elevationGain ?? 0), 0), fmt: v => `${int(v)} m`, summary: 'total' } },
  // ---- Sommeil et récupération ----
  { id: 'sleepLastNight', group: 'recovery', Icon: BedSingle, label: 'Nuit dernière', detail: { kind: 'sleep', metric: 'duration' },
    // Valeur ajoutée par rapport à la moyenne : l'écart de la nuit dernière avec la semaine
    period: c => {
      const h = lastNight(c); const avg = healthAvg(c, x => x.sleepSec);
      if (h?.sleepSec && avg) {
        const d = h.sleepSec - avg;
        return Math.abs(d) < 300 ? 'comme ta moyenne' : `${d > 0 ? '+' : '−'}${hmShort(Math.abs(d))} vs moy.`;
      }
      return h?.sleepScore ? `score ${Math.round(h.sleepScore)}` : 'sommeil';
    },
    value: c => { const h = lastNight(c); return h?.sleepSec ? hm(h.sleepSec) : NONE; } },
  { id: 'sleepAvg', group: 'recovery', Icon: Moon, label: 'Sommeil', period: 'moy. par nuit · sem.', detail: { kind: 'sleep', metric: 'duration' },
    value: c => { const v = healthAvg(c, h => h.sleepSec); return v ? hm(v) : NONE; } },
  { id: 'sleepScore', group: 'recovery', Icon: BedDouble, label: 'Sommeil', period: 'score moyen · sem.', detail: { kind: 'sleep', metric: 'score' },
    value: c => { const v = healthAvg(c, h => h.sleepScore); return v ? String(Math.round(v)) : NONE; } },
  { id: 'bedtime', group: 'recovery', Icon: Clock, label: 'Coucher', period: 'moyenne · semaine', detail: { kind: 'sleep', metric: 'bedtime' },
    value: c => { const v = healthAvg(c, h => (h.sleepStart ? bedMinutes(h.sleepStart) + 1 : undefined)); return v ? fmtBed(v - 1) : NONE; } },
  { id: 'hrv', group: 'recovery', Icon: AudioWaveform, label: 'VFC', period: 'moyenne par nuit', value: c => { const v = healthAvg(c, h => h.hrv); return v ? `${Math.round(v)} ms` : NONE; },
    series: health(h => h.hrv, v => `${Math.round(v)} ms`, { related: [DAY_FIELDS.resting, DAY_FIELDS.sleep] }) },
  { id: 'restingHr', group: 'recovery', Icon: Heart, label: 'FC au repos', period: 'moyenne · semaine', value: c => { const v = healthAvg(c, h => h.restingHr); return v ? `${Math.round(v)} bpm` : NONE; },
    series: health(h => h.restingHr, bpm, { lowerIsBetter: true, related: [DAY_FIELDS.minHr, DAY_FIELDS.maxHr, DAY_FIELDS.hrv] }) },
  { id: 'bodyBattery', group: 'recovery', Icon: BatteryMedium, label: 'Body Battery', period: 'max moyen par jour', value: c => { const v = healthAvg(c, h => h.bodyBattery); return v ? String(Math.round(v)) : NONE; },
    series: health(h => h.bodyBattery, int, { related: [DAY_FIELDS.bbLow, DAY_FIELDS.stress, DAY_FIELDS.sleep] }) },
  { id: 'stress', group: 'recovery', Icon: Brain, label: 'Stress', period: 'moyenne par jour', value: c => { const v = healthAvg(c, h => h.stress); return v ? String(Math.round(v)) : NONE; },
    series: health(h => h.stress, int, { lowerIsBetter: true, related: [DAY_FIELDS.bbHigh, DAY_FIELDS.bbLow, DAY_FIELDS.resting] }) },
];

/** Tuile qu'on peut toucher pour voir son historique */
export const tileOpens = (t: GlanceTile) => !!(t.series || t.detail);

export const tileById = (id: string) => GLANCE_TILES.find(t => t.id === id);

/** Anciennes tuiles → nouvelles (mise à jour des réglages enregistrés) */
export const LEGACY_TILES: Record<string, string> = {
  sets: 'setsWeek', reps: 'repsWeek', volume: 'volumeWeek', activeDays: 'activeDays', regularity: 'regularity',
  month: 'sessionsMonth', total: 'sessionsTotal', lastSession: 'lastSession', bestFlame: 'bestFlame', sessionHr: 'strengthHr',
  trainingLoad: 'loadWeek', runKm: 'runKmWeek', runKmMonth: 'runKmMonth', runCount: 'runCountWeek', runPace: 'paceWeek',
  longestRun: 'longestRun', elevation: 'elevationWeek', calories: 'caloriesWeek', sleep: 'sleepAvg', sleepScore: 'sleepScore',
  hrv: 'hrv', restingHr: 'restingHr', bodyBattery: 'bodyBattery', stress: 'stress', steps: 'steps', vo2max: 'vo2max', weight: 'weight',
};
