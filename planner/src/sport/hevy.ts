// Séances Hevy : appels au serveur PlannerOS (qui détient la clé Hevy),
// statistiques et lien avec l'agenda.
import { toLocalDateStr } from '@/lib/dateUtils';
import type { TaskItem } from '@/types';
import type { SportType } from './icons';

export interface HevySet {
  index: number; type: string; weight_kg: number | null; reps: number | null;
  distance_meters: number | null; duration_seconds: number | null; rpe: number | null;
}
export interface HevyExercise { index: number; title: string; notes: string | null; exercise_template_id: string; superset_id?: number | null; sets: HevySet[] }
export interface HevyTemplate { primary: string | null; secondary: string[]; type?: string | null; equipment?: string | null; thumb?: string | null }
export interface HevyWorkout {
  id: string; title: string; description: string | null;
  start_time: string; end_time: string; updated_at: string; exercises: HevyExercise[];
  /** Activité venue de Garmin (course, vélo…) : résumé sans exercices */
  garmin?: GarminSummary;
  /** Séance Hevy : données de la montre Garmin enregistrées au même moment */
  watch?: GarminSummary;
  /** Activités regroupées en une seule (enchaînées à quelques minutes d'écart) */
  members?: HevyWorkout[];
  /** Photos et vidéos ajoutées à la séance dans Hevy */
  media?: { type: string; url: string; thumbnail_url?: string | null }[];
  /** Activité ajoutée à la main dans PlannerOS (synchronisée avec le planning sport) */
  manual?: { type: SportType };
}
export interface HealthDay {
  sleepSec?: number; sleepScore?: number; hrv?: number; restingHr?: number; steps?: number;
  stress?: number; bodyBattery?: number; vo2max?: number; weightKg?: number; intensityMin?: number; activeKcal?: number;
  // Détail de la nuit (rangée sur le jour du réveil, comme dans Garmin Connect)
  deepSec?: number; lightSec?: number; remSec?: number; awakeSec?: number;
  sleepStart?: number; sleepEnd?: number; respiration?: number; spo2?: number; sleepStress?: number; awakeCount?: number;
  /** Phases de la nuit : [début ms, fin ms, niveau] — 0 profond, 1 léger, 2 paradoxal, 3 éveil */
  stages?: [number, number, number][];
  // Journée
  totalKcal?: number; distanceM?: number; floors?: number; minHr?: number; maxHr?: number; bbLow?: number;
}
export interface GarminSummary {
  type: string; distance: number | null; duration: number; movingDuration: number | null;
  avgHr: number | null; maxHr: number | null; calories: number | null; elevationGain: number | null; avgSpeed: number | null;
  location?: string | null;
  hrZones?: number[] | null; aerobicTE?: number | null; anaerobicTE?: number | null; trainingLoad?: number | null;
  bodyBattery?: number | null; intensityMin?: number | null; avgCadence?: number | null; maxSpeed?: number | null; avgRespiration?: number | null;
}

export type HevyAction = 'status' | 'connect' | 'disconnect' | 'pull' | 'plan' | 'plan-save' | 'garmin-connect' | 'garmin-disconnect';

export async function callHevy(code: string, action: HevyAction, apiKey?: string, plan?: unknown) {
  const res = await fetch('/planner-api/hevy/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, action, apiKey, plan }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string; connected?: boolean; count?: number; userName?: string | null;
    webhook?: boolean; workouts?: HevyWorkout[]; connectedAt?: number; changed?: number;
    templates?: Record<string, HevyTemplate>; plan?: unknown; garmin?: boolean;
    garminWatch?: HevyWorkout[]; health?: Record<string, HealthDay>; garminReport?: Record<string, string> | null;
    sources?: { hevy: { at: number; error: string | null } | null; garmin: { at: number; healthAt: number | null; error: string | null } | null };
  };
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
  return data;
}

// ---------- Statistiques ----------
export const workoutDate = (w: HevyWorkout) => toLocalDateStr(new Date(w.start_time));
export const durationMin = (w: HevyWorkout) =>
  Math.max(0, Math.round((new Date(w.end_time).getTime() - new Date(w.start_time).getTime()) / 60000));

const workSets = (e: HevyExercise) => e.sets.filter(s => s.type !== 'warmup');

export function workoutStats(w: HevyWorkout): { sets: number; reps: number; volume: number; km: number; minutes: number; exercises: number } {
  if (w.members?.length) {
    const parts = w.members.map(workoutStats);
    const sum = (f: (p: typeof parts[number]) => number) => parts.reduce((a, p) => a + f(p), 0);
    return {
      sets: sum(p => p.sets), reps: sum(p => p.reps), volume: sum(p => p.volume),
      km: Math.round(sum(p => p.km) * 10) / 10, minutes: durationMin(w), exercises: sum(p => p.exercises),
    };
  }
  let sets = 0, reps = 0, volume = 0, meters = 0;
  for (const e of w.exercises) for (const s of workSets(e)) {
    sets++;
    reps += s.reps ?? 0;
    volume += (s.weight_kg ?? 0) * (s.reps ?? 0);
    meters += s.distance_meters ?? 0;
  }
  meters += w.garmin?.distance ?? 0;
  return { sets, reps, volume: Math.round(volume), km: Math.round(meters / 100) / 10, minutes: durationMin(w), exercises: w.exercises.length };
}

export function formatMinutes(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Meilleure série (réps) et charge max par exercice */
export function personalRecords(workouts: HevyWorkout[]) {
  const map = new Map<string, { title: string; bestReps: number; bestWeight: number; lastDate: string; sessions: number }>();
  for (const w of workouts) for (const e of w.exercises) {
    const r = map.get(e.exercise_template_id) ?? { title: e.title, bestReps: 0, bestWeight: 0, lastDate: '', sessions: 0 };
    r.sessions++;
    for (const s of workSets(e)) {
      r.bestReps = Math.max(r.bestReps, s.reps ?? 0);
      r.bestWeight = Math.max(r.bestWeight, s.weight_kg ?? 0);
    }
    if (workoutDate(w) > r.lastDate) r.lastDate = workoutDate(w);
    map.set(e.exercise_template_id, r);
  }
  return [...map.values()].sort((a, b) => b.sessions - a.sessions);
}

// ---------- Lien avec l'agenda ----------
const SPORT_WORDS = /(sport|workout|s[ée]ance|muscu|street|entra[iî]nement|gym|fitness|course|running|footing|\brun\b|pompes|tractions|renfo|hevy)/i;
const SPORT_ICONS = new Set(['Dumbbell', 'Bike', 'Footprints', 'HeartPulse', 'Waves', 'PersonStanding', 'MountainSnow', 'Volleyball']);

export function isSportTask(t: TaskItem): boolean {
  return !!t.sportFor || SPORT_WORDS.test(t.title) || SPORT_ICONS.has(t.icon);
}

const WATCH_WINDOW_MS = 3 * 3600_000;

/**
 * Rattache à chaque séance Hevy l'activité de la montre enregistrée au même moment
 * (chevauchement, ou écart de moins de 3 h). Une activité de montre sans séance Hevy
 * devient une séance à part entière au bout de 6 h.
 */
export function mergeWatch(raw: HevyWorkout[], watch: HevyWorkout[], now = Date.now()): HevyWorkout[] {
  const used = new Set<string>();
  const result = raw.map(w => {
    if (w.garmin) return w;
    const s = Date.parse(w.start_time), e = Date.parse(w.end_time);
    let best: HevyWorkout | null = null, bestD = Infinity;
    for (const g of watch) {
      if (used.has(g.id)) continue;
      const gs = Date.parse(g.start_time), ge = Date.parse(g.end_time);
      const d = gs < e && ge > s ? 0 : Math.min(Math.abs(gs - s), Math.abs(gs - e), Math.abs(ge - s));
      if (d <= WATCH_WINDOW_MS && d < bestD) { best = g; bestD = d; }
    }
    if (!best) return w;
    used.add(best.id);
    return { ...w, watch: best.garmin };
  });
  for (const g of watch) if (!used.has(g.id) && now - Date.parse(g.end_time) > 6 * 3600_000) result.push(g);
  return result.sort((a, b) => b.start_time.localeCompare(a.start_time));
}

/** Forme enregistrée en base locale (sans les regroupements, calculés à la volée) */
export type StoredWorkout = Omit<HevyWorkout, 'members' | 'exercises'> & { exercises: HevyExercise[] };
