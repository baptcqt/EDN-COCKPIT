// Estimation du temps : compare la durée prévue et le temps réellement passé
// en mode Focus, pour aider à mieux planifier (difficulté fréquente avec un TDAH).
import type { TaskItem } from '@/types';

export interface EstimationStats {
  sessions: number;
  /** Temps réel / temps prévu (1.4 = les tâches prennent 40 % de plus que prévu) */
  ratio: number;
}

const MIN_SESSIONS = 3;
const MAX_SESSIONS = 30;

export function getEstimationStats(tasks: TaskItem[]): EstimationStats | null {
  const sessions = tasks
    .flatMap(t => t.focusSessions ?? [])
    .filter(s => s.plannedMinutes > 0 && s.actualMinutes > 0)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, MAX_SESSIONS);
  if (sessions.length < MIN_SESSIONS) return null;

  const planned = sessions.reduce((sum, s) => sum + s.plannedMinutes, 0);
  const actual = sessions.reduce((sum, s) => sum + s.actualMinutes, 0);
  return { sessions: sessions.length, ratio: actual / planned };
}

/** Écart notable seulement (au-delà de ±15 %), sinon pas de conseil. */
export function isSignificant(stats: EstimationStats | null): stats is EstimationStats {
  return stats !== null && Math.abs(stats.ratio - 1) >= 0.15;
}

export function formatRatio(ratio: number): string {
  const pct = Math.round((ratio - 1) * 100);
  return `${pct > 0 ? '+' : ''}${pct} %`;
}

/** Durée conseillée, arrondie aux 5 minutes. */
export function suggestDuration(plannedMinutes: number, ratio: number): number {
  return Math.max(5, Math.round((plannedMinutes * ratio) / 5) * 5);
}
