// Regroupement d'activités enchaînées (ex. course → street workout → course) en une seule séance.
import { addDays, parseISO } from 'date-fns';
import { toLocalDateStr } from '@/lib/dateUtils';
import { workoutDate, type HevyWorkout } from './hevy';
import type { WorkoutGroup } from './plan';

/** Pause maximale entre deux activités pour proposer de les regrouper */
export const GROUP_GAP_MS = 30 * 60_000;

export const groupKey = (ids: string[]) => [...ids].sort().join('+');

/** Remplace les activités regroupées par une seule activité « parente » */
export function applyGroups(workouts: HevyWorkout[], groups: Record<string, WorkoutGroup> = {}): HevyWorkout[] {
  const byId = new Map(workouts.map(w => [w.id, w]));
  const used = new Set<string>();
  const units: HevyWorkout[] = [];
  for (const [gid, g] of Object.entries(groups)) {
    const members = g.members.map(id => byId.get(id)).filter((w): w is HevyWorkout => !!w && !used.has(w.id))
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
    if (members.length < 2) continue;
    members.forEach(m => used.add(m.id));
    const end = members.reduce((m, w) => (w.end_time > m ? w.end_time : m), members[0].end_time);
    units.push({
      id: `grp-${gid}`, title: g.title, description: null,
      start_time: members[0].start_time, end_time: end, updated_at: '',
      exercises: members.flatMap(m => m.exercises), members,
    });
  }
  for (const w of workouts) if (!used.has(w.id)) units.push(w);
  return units.sort((a, b) => b.start_time.localeCompare(a.start_time));
}

export interface GroupSuggestion { key: string; members: HevyWorkout[] }

/** Activités enchaînées à moins de 30 min d'écart, pas encore regroupées ni refusées */
export function groupSuggestions(workouts: HevyWorkout[], groups: Record<string, WorkoutGroup> = {}, refused: string[] = [], today: string): GroupSuggestion[] {
  const inGroup = new Set(Object.values(groups).flatMap(g => g.members));
  const minDate = toLocalDateStr(addDays(parseISO(today), -14));
  const list = workouts.filter(w => !inGroup.has(w.id) && workoutDate(w) >= minDate)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const out: GroupSuggestion[] = [];
  let chain: HevyWorkout[] = [];
  let chainEnd = 0;
  const flush = () => {
    if (chain.length >= 2) {
      const key = groupKey(chain.map(w => w.id));
      if (!refused.includes(key)) out.push({ key, members: chain });
    }
  };
  for (const w of list) {
    const start = Date.parse(w.start_time);
    if (chain.length && start - chainEnd <= GROUP_GAP_MS) {
      chain.push(w);
    } else {
      flush();
      chain = [w];
      chainEnd = 0;
    }
    chainEnd = Math.max(chainEnd, Date.parse(w.end_time));
  }
  flush();
  return out.reverse();
}
