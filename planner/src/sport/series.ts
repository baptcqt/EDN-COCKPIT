// Séries des tuiles « coup d'œil » : une valeur par jour, par semaine ou par mois,
// calculée à partir des données Garmin (santé) ou des séances.
import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import { fr } from 'date-fns/locale';
import { workoutDate, type HealthDay, type HevyWorkout } from './hevy';

export type Span = 'day' | 'week' | 'month';
export const SPAN_LABEL: Record<Span, string> = { day: 'Jour', week: 'Semaine', month: 'Mois' };
/** Nombre de barres affichées */
export const SPAN_COUNT: Record<Span, number> = { day: 14, week: 12, month: 12 };

export interface Bucket {
  key: string;
  /** Premier et dernier jour couverts (inclus) */
  from: string; to: string;
  /** Étiquette courte sous la barre */
  axis: string;
  /** Date en toutes lettres, affichée au toucher */
  title: string;
}

const ds = (d: Date) => format(d, 'yyyy-MM-dd');
const clean = (s: string) => s.replace(/\./g, '');

export function makeBuckets(span: Span, today: string, count = SPAN_COUNT[span]): Bucket[] {
  const t = parseISO(today);
  const out: Bucket[] = [];
  for (let i = count - 1; i >= 0; i--) {
    if (span === 'day') {
      const d = addDays(t, -i);
      out.push({ key: ds(d), from: ds(d), to: ds(d), axis: format(d, 'd'), title: clean(format(d, 'EEE d MMM', { locale: fr })) });
    } else if (span === 'week') {
      const m = startOfWeek(addDays(t, -7 * i), { weekStartsOn: 1 });
      const end = addDays(m, 6);
      const sameMonth = m.getMonth() === end.getMonth();
      out.push({
        key: ds(m), from: ds(m), to: ds(end), axis: format(m, 'd/MM'),
        title: clean(sameMonth ? `${format(m, 'd')}–${format(end, 'd MMM', { locale: fr })}` : `${format(m, 'd MMM', { locale: fr })} – ${format(end, 'd MMM', { locale: fr })}`),
      });
    } else {
      const m = new Date(t.getFullYear(), t.getMonth() - i, 1);
      const end = new Date(m.getFullYear(), m.getMonth() + 1, 0);
      out.push({ key: format(m, 'yyyy-MM'), from: ds(m), to: ds(end), axis: clean(format(m, 'MMM', { locale: fr })).slice(0, 4), title: format(m, 'MMMM yyyy', { locale: fr }) });
    }
  }
  return out;
}

export type HealthField = { label: string; get: (h: HealthDay) => number | undefined; fmt: (v: number) => string };

export type Series = ({
  kind: 'health';
  /** Valeur d'une période à partir de ses jours (seulement ceux qui ont une donnée) */
  reduce: (days: HealthDay[]) => number | null;
  /** Autres mesures du même jour / de la même période (comme dans Garmin Connect) */
  related?: HealthField[];
} | {
  kind: 'workouts';
  /** Séances regroupées (un regroupement compte pour une) plutôt qu'une ligne par activité */
  units?: boolean;
  filter?: (w: HevyWorkout) => boolean;
  reduce: (list: HevyWorkout[]) => number | null;
}) & {
  fmt: (v: number) => string;
  /** Repère du haut : moyenne des périodes, ou total */
  summary: 'avg' | 'total';
  /** Périodes possibles (par défaut : jour, semaine, mois) */
  spans?: Span[];
  /** Plus haut = mieux (false : FC au repos, stress, allure…) */
  lowerIsBetter?: boolean;
  /** Durées (repères ronds en minutes / heures) */
  time?: boolean;
};

export interface SeriesCtx { health: Record<string, HealthDay>; all: HevyWorkout[]; unitsAll: HevyWorkout[] }

export const inBucket = (d: string, b: Bucket) => d >= b.from && d <= b.to;

export function healthDays(ctx: SeriesCtx, b: Bucket) {
  return Object.keys(ctx.health).filter(d => inBucket(d, b)).sort().map(d => ctx.health[d]);
}

export function bucketWorkouts(s: Series & { kind: 'workouts' }, ctx: SeriesCtx, b: Bucket) {
  return (s.units ? ctx.unitsAll : ctx.all).filter(w => (!s.filter || s.filter(w)) && inBucket(workoutDate(w), b));
}

export function seriesValues(s: Series, ctx: SeriesCtx, buckets: Bucket[], today: string): (number | null)[] {
  return buckets.map(b => {
    if (b.from > today) return null;
    return s.kind === 'health' ? s.reduce(healthDays(ctx, b)) : s.reduce(bucketWorkouts(s, ctx, b));
  });
}

/** Moyenne d'un champ santé sur les jours qui en ont un */
export const avgOf = (get: (h: HealthDay) => number | undefined) => (days: HealthDay[]) => {
  const v = days.map(get).filter((x): x is number => typeof x === 'number' && x > 0);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Résumé d'une série affichée : moyenne (ou total), meilleure et plus basse période */
export function summarize(values: (number | null)[], s: Series) {
  const vals = values.filter((v): v is number => v !== null);
  const nonZero = s.kind === 'workouts' && s.summary === 'total' ? vals.filter(v => v > 0) : vals;
  if (!vals.length) return null;
  const total = vals.reduce((a, b) => a + b, 0);
  const pick = (better: boolean) => {
    let idx = -1;
    values.forEach((v, i) => {
      if (v === null || (s.summary === 'total' && v === 0)) return;
      if (idx < 0 || (better !== !!s.lowerIsBetter ? v > values[idx]! : v < values[idx]!)) idx = i;
    });
    return idx;
  };
  return { avg: total / vals.length, total, best: pick(true), low: pick(false), active: nonZero.length };
}
