// Minuteur Focus plein écran : choix de la durée si la tâche a déjà commencé,
// respiration de 5 s, décompte, puis dépassement.
// Le temps est calculé à partir de l'heure réelle (pas d'un compteur) : il reste
// exact même si le téléphone se verrouille ou si l'app passe en arrière-plan.
import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { X, Play, Pause, Check } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { playFocusEndSound } from '@/lib/audio';
import { toLocalDateStr, timeToMinutes, minutesToTime, getTasksForDate } from '@/lib/dateUtils';
import { getEstimationStats, isSignificant, formatRatio } from '@/lib/estimation';
import { useHaptics } from '@/hooks/useHaptics';
import { closeFocusLog, heartbeatFocusLog, pauseFocusLog, resumeFocusLog, startFocusLog } from '@/lib/focusLogs';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { publishFocus } from '@/lib/desktopBridge';

type FocusPhase = 'choose' | 'breathing' | 'running' | 'done';
type FocusMode = 'remaining' | 'full';

const BREATH_SECONDS = 5;

function formatClock(totalSeconds: number): string {
  const abs = Math.abs(totalSeconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function FocusTimer() {
  const { focusTaskId, focusDate, tasks, stopFocus, toggleTaskComplete, updateTask, settings } = useAppStore(
    useShallow(state => ({
      focusTaskId: state.focusTaskId,
      focusDate: state.focusDate,
      tasks: state.tasks,
      stopFocus: state.stopFocus,
      toggleTaskComplete: state.toggleTaskComplete,
      updateTask: state.updateTask,
      settings: state.settings,
    }))
  );
  const { vibrateSuccess } = useHaptics();
  const task = tasks.find(t => t.id === focusTaskId);

  const [phase, setPhase] = useState<FocusPhase>('breathing');
  const [mode, setMode] = useState<FocusMode>('full');
  /** Durée visée (s), fixée au démarrage du chrono */
  const [targetSeconds, setTargetSeconds] = useState<number | null>(null);
  const [phaseStartedAt, setPhaseStartedAt] = useState(() => Date.now());
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [pausedTotal, setPausedTotal] = useState(0);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const endAlertedRef = useRef(false);
  /** Ligne du journal Focus (focusLogs) de la session en cours */
  const logIdRef = useRef<string | null>(null);
  const logStartRef = useRef<Promise<string> | null>(null);

  // Fin prévue (ms) de l'occurrence lancée, si la tâche est déjà en cours aujourd'hui
  const occurrenceDate = focusDate ?? task?.date ?? toLocalDateStr();
  const plannedEndMs = (() => {
    if (!task?.startTime || task.isAllDay || occurrenceDate !== toLocalDateStr()) return null;
    const [y, m, d] = occurrenceDate.split('-').map(Number);
    const start = new Date(y, m - 1, d, 0, 0, 0, 0).getTime() + timeToMinutes(task.startTime) * 60_000;
    if (Date.now() < start) return null; // pas encore commencée : durée complète
    return start + task.durationMinutes * 60_000;
  })();
  const minutesLeftAtOpen = plannedEndMs ? Math.floor((plannedEndMs - Date.now()) / 60_000) : null;
  // Proposer le choix seulement si du temps a vraiment été perdu (≥ 2 min) et qu'il en reste
  const offerChoice = minutesLeftAtOpen !== null && task
    && minutesLeftAtOpen >= 1 && minutesLeftAtOpen <= task.durationMinutes - 2;

  // Tâche suivante ce jour-là (pour expliquer pourquoi s'arrêter à l'heure)
  const nextTask = (() => {
    if (!task?.startTime || !plannedEndMs) return null;
    const endMin = timeToMinutes(task.startTime) + task.durationMinutes;
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    return getTasksForDate(tasks, occurrenceDate)
      .filter(t => t.id !== task.id && t.startTime && !t.isAllDay)
      .filter(t => timeToMinutes(t.startTime!) >= nowMin && timeToMinutes(t.startTime!) <= endMin + 30)
      .sort((a, b) => timeToMinutes(a.startTime!) - timeToMinutes(b.startTime!))[0] ?? null;
  })();

  // Nouvelle session à chaque ouverture
  useEffect(() => {
    if (!focusTaskId) return;
    setPhase(offerChoice ? 'choose' : 'breathing');
    setMode('full');
    setTargetSeconds(null);
    setPhaseStartedAt(Date.now());
    setPausedAt(null);
    setPausedTotal(0);
    setEndedAt(null);
    endAlertedRef.current = false;
    logIdRef.current = null;
    logStartRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTaskId]);

  // Journal : id de la session (attend la création si elle est en cours)
  const logId = async () => logIdRef.current ?? (logStartRef.current ? await logStartRef.current : null);
  const closeLog = async (status: 'finished' | 'cancelled') => {
    const id = await logId();
    logIdRef.current = null;
    logStartRef.current = null;
    if (id) await closeFocusLog(id, status);
  };

  const startRunning = () => {
    const startedAt = Date.now();
    const full = Math.max(60, (task?.durationMinutes || 25) * 60);
    setTargetSeconds(
      mode === 'remaining' && plannedEndMs
        ? Math.max(60, Math.round((plannedEndMs - startedAt) / 1000))
        : full
    );
    setPhase('running');
    setPhaseStartedAt(startedAt);
    // Début du travail réel : on ouvre une ligne dans le journal Focus
    if (task && !logStartRef.current) {
      const date = focusDate ?? task.date ?? toLocalDateStr();
      const cat = (settings.categories ?? []).find(c => c.id === task.categoryId)?.name ?? null;
      const planned = Math.max(1, task.durationMinutes || 25);
      logStartRef.current = startFocusLog(task, date, planned, cat).then(id => (logIdRef.current = id));
    }
  };

  const chooseMode = (m: FocusMode) => {
    setMode(m);
    if (task && task.focusMode !== m) void updateTask(task.id, { focusMode: m });
    setPhase('breathing');
    setPhaseStartedAt(Date.now());
  };

  // Rafraîchit l'affichage ; l'heure réelle fait foi
  useEffect(() => {
    if (!focusTaskId || phase === 'done') return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [focusTaskId, phase]);

  const plannedSeconds = targetSeconds ?? Math.max(60, (task?.durationMinutes || 25) * 60);
  const plannedMinutes = Math.round(plannedSeconds / 60);
  const elapsedMs = phase === 'breathing'
    ? 0
    : (endedAt ?? pausedAt ?? now) - phaseStartedAt - pausedTotal;
  const elapsedSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const remainingSeconds = plannedSeconds - elapsedSeconds;
  const isOvertime = phase === 'running' && remainingSeconds < 0;

  // Version bureau : le Cockpit affiche ce minuteur en haut à droite
  useEffect(() => {
    publishFocus(focusTaskId && phase !== 'done'
      ? { active: true, title: task?.title, remaining: remainingSeconds, paused: !!pausedAt, phase }
      : { active: false });
  }, [focusTaskId, phase, remainingSeconds, pausedAt, task?.title]);
  const breathLeft = Math.max(0, BREATH_SECONDS - Math.floor((now - phaseStartedAt) / 1000));

  // Fin de la respiration
  useEffect(() => {
    if (phase === 'breathing' && focusTaskId && breathLeft === 0) startRunning();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, breathLeft, focusTaskId]);

  // Signal sonore une seule fois quand le temps prévu est écoulé (on continue
  // ensuite à compter le dépassement pour mesurer le temps réel)
  useEffect(() => {
    if (phase === 'running' && remainingSeconds <= 0 && !endAlertedRef.current) {
      endAlertedRef.current = true;
      if (settings.soundEnabled) playFocusEndSound();
      vibrateSuccess();
    }
  }, [phase, remainingSeconds, settings.soundEnabled, vibrateSuccess]);

  const togglePause = () => {
    if (pausedAt) {
      setPausedTotal(t => t + (Date.now() - pausedAt));
      setPausedAt(null);
      void logId().then(id => { if (id) void resumeFocusLog(id); });
    } else {
      setPausedAt(Date.now());
      void logId().then(id => { if (id) void pauseFocusLog(id); });
    }
  };

  // Signe de vie toutes les 15 s pendant le travail (et quand l'app passe en arrière-plan)
  useEffect(() => {
    if (phase !== 'running' || pausedAt) return;
    const beat = () => { const id = logIdRef.current; if (id) void heartbeatFocusLog(id); };
    const interval = setInterval(beat, 15_000);
    document.addEventListener('visibilitychange', beat);
    window.addEventListener('pagehide', beat);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', beat); window.removeEventListener('pagehide', beat); };
  }, [phase, pausedAt]);

  const finish = () => {
    if (pausedAt) {
      setPausedTotal(t => t + (Date.now() - pausedAt));
      setPausedAt(null);
    }
    setEndedAt(Date.now());
    setPhase('done');
    // « J'ai fini » clôt la session tout de suite (sans attendre la confirmation)
    void closeLog('finished');
  };

  // Quitter avec la croix : la session en cours est annulée (gardée si ≥ 60 s de travail)
  const quit = () => {
    void closeLog('cancelled');
    stopFocus();
  };

  const actualMinutes = Math.round(elapsedSeconds / 60);

  const saveSession = useCallback(async () => {
    if (!task || actualMinutes < 1) return;
    const session = {
      date: focusDate ?? task.date ?? toLocalDateStr(),
      // En mode « temps restant », on compare au temps visé (sinon l'estimation serait faussée)
      plannedMinutes,
      actualMinutes,
      endedAt: Date.now(),
    };
    await updateTask(task.id, { focusSessions: [...(task.focusSessions ?? []), session].slice(-50) });
  }, [task, focusDate, actualMinutes, plannedMinutes, updateTask]);

  // Version bureau : Espace met en pause / reprend, Entrée termine la session
  useEffect(() => {
    if (!focusTaskId || phase !== 'running') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.code === 'Space') { e.preventDefault(); togglePause(); }
      else if (e.key === 'Enter') { e.preventDefault(); finish(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const handleComplete = async () => {
    if (!task) return;
    await saveSession();
    const date = focusDate ?? task.date ?? toLocalDateStr();
    const alreadyDone = task.recurrence !== 'none'
      ? task.completedDates?.includes(date)
      : task.completed;
    if (!alreadyDone) await toggleTaskComplete(task.id, date);
    stopFocus();
  };

  const handleCloseWithoutCompleting = async () => {
    await saveSession();
    stopFocus();
  };

  if (!focusTaskId || !task) return null;

  const progress = phase === 'running' ? Math.min(1, elapsedSeconds / plannedSeconds) : phase === 'done' ? 1 : 0;
  const circumference = 2 * Math.PI * 110;
  const strokeDashoffset = circumference * (1 - progress);
  const ringColor = isOvertime ? '#F5B731' : task.color;

  const stats = getEstimationStats(tasks);
  const diffMinutes = actualMinutes - plannedMinutes;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center"
      style={{ backgroundColor: '#000000' }}
    >
      <motion.button
        type="button"
        whileTap={{ scale: 0.88 }}
        onClick={quit}
        className="absolute top-safe right-6 flex h-11 w-11 items-center justify-center rounded-full"
        style={{ backgroundColor: '#1C1C1E' }}
        aria-label="Quitter le mode Focus"
      >
        <X size={20} color="#8E8E93" />
      </motion.button>

      <div className="mb-10 text-center px-8">
        <div
          className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 mb-3"
          style={{ backgroundColor: `${task.color}25` }}
        >
          <DynamicIcon name={task.icon} size={16} color={task.color} />
          <span className="text-xs font-semibold" style={{ color: task.color }}>
            Mode Focus · {phase === 'choose' ? `${task.durationMinutes} min prévues` : `${plannedMinutes} min${mode === 'remaining' ? ` · fin ${minutesToTime(timeToMinutes(task.startTime!) + task.durationMinutes)}` : ''}`}
          </span>
        </div>
        <h1 className="text-2xl font-bold text-white">{task.title}</h1>
      </div>

      <div className="relative flex items-center justify-center h-[260px] w-[260px]">
        <svg width="260" height="260" className="absolute">
          <circle cx="130" cy="130" r="110" fill="none" stroke="#1C1C1E" strokeWidth="8" />
          {phase !== 'breathing' && (
            <circle
              cx="130"
              cy="130"
              r="110"
              fill="none"
              stroke={ringColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 130 130)"
              style={{ transition: 'stroke-dashoffset 0.3s linear' }}
            />
          )}
        </svg>

        {phase === 'choose' && minutesLeftAtOpen !== null && (
          <div className="h-44 w-44 flex flex-col items-center justify-center text-center">
            <span className="text-sm" style={{ color: '#8E8E93' }}>Déjà commencée depuis</span>
            <span className="text-3xl font-bold text-white tabular-nums">
              {task.durationMinutes - minutesLeftAtOpen} min
            </span>
          </div>
        )}

        {phase === 'breathing' && (
          <motion.div
            animate={{ scale: [1, 1.28, 1] }}
            transition={{ duration: BREATH_SECONDS, ease: 'easeInOut' }}
            className="h-44 w-44 rounded-full flex flex-col items-center justify-center text-center px-4"
            style={{ backgroundColor: `${task.color}22`, border: `3px solid ${task.color}` }}
          >
            <span className="text-lg font-bold text-white">Prends une grande inspiration</span>
            <span className="text-sm mt-1 tabular-nums" style={{ color: '#8E8E93' }}>
              {breathLeft}s
            </span>
          </motion.div>
        )}

        {phase === 'running' && (
          <div className="h-44 w-44 flex flex-col items-center justify-center">
            <span className="text-5xl font-bold tabular-nums" style={{ color: isOvertime ? '#F5B731' : '#FFFFFF' }}>
              {isOvertime ? '+' : ''}{formatClock(remainingSeconds)}
            </span>
            <span className="text-sm mt-2 text-center" style={{ color: '#8E8E93' }}>
              {pausedAt ? 'En pause' : isOvertime ? 'Temps prévu dépassé' : 'Concentration'}
            </span>
          </div>
        )}

        {phase === 'done' && (
          <motion.div
            initial={{ scale: 0.6 }}
            animate={{ scale: 1 }}
            className="h-44 w-44 flex flex-col items-center justify-center text-center"
          >
            <span className="text-5xl">🎉</span>
            <span className="text-base mt-2 font-semibold text-white">Session terminée !</span>
            <span className="text-xs mt-1" style={{ color: '#8E8E93' }}>
              Visé {plannedMinutes} min · réel {actualMinutes} min
            </span>
          </motion.div>
        )}
      </div>

      {phase === 'done' && (
        <div className="mt-6 px-8 text-center text-sm max-w-sm" style={{ color: '#C7C7CC' }}>
          {actualMinutes < 1
            ? 'Session trop courte pour être comptée.'
            : Math.abs(diffMinutes) <= Math.max(2, plannedMinutes * 0.1)
              ? 'Pile dans les temps, bien estimé !'
              : diffMinutes > 0
                ? `${diffMinutes} min de plus que prévu.`
                : `${-diffMinutes} min de moins que prévu.`}
          {isSignificant(stats) && (
            <span className="block mt-1" style={{ color: '#8E8E93' }}>
              En moyenne, tes tâches prennent {formatRatio(stats.ratio)} du temps prévu ({stats.sessions} sessions).
            </span>
          )}
        </div>
      )}

      <div className="mt-8 flex flex-col items-center gap-4">
        {phase === 'choose' && minutesLeftAtOpen !== null && task.startTime && (
          <div className="flex w-[300px] flex-col gap-3">
            {([
              {
                m: 'remaining' as const,
                title: `Temps restant · ${minutesLeftAtOpen} min`,
                sub: nextTask
                  ? `Fini à ${minutesToTime(timeToMinutes(task.startTime) + task.durationMinutes)}, avant « ${nextTask.title} » (${nextTask.startTime})`
                  : `Fini à l'heure prévue, ${minutesToTime(timeToMinutes(task.startTime) + task.durationMinutes)}`,
              },
              {
                m: 'full' as const,
                title: `Durée complète · ${task.durationMinutes} min`,
                sub: `Fini vers ${(() => { const d = new Date(Date.now() + task.durationMinutes * 60_000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; })()}, quitte à déborder`,
              },
            ]).map(opt => {
              const usual = task.focusMode === opt.m;
              return (
                <motion.button
                  key={opt.m}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => chooseMode(opt.m)}
                  className="rounded-2xl px-4 py-3 text-left"
                  style={{
                    backgroundColor: usual ? `${task.color}30` : '#1C1C1E',
                    border: `2px solid ${usual ? task.color : 'transparent'}`,
                  }}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{opt.title}</span>
                    {usual && (
                      <span className="text-[10px] font-semibold uppercase" style={{ color: task.color }}>Habituel</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs" style={{ color: '#8E8E93' }}>{opt.sub}</span>
                </motion.button>
              );
            })}
          </div>
        )}

        {phase === 'running' && (
          <div className="flex items-center gap-6">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={togglePause}
              className="flex h-16 w-16 items-center justify-center rounded-full"
              style={{ backgroundColor: '#1C1C1E' }}
              aria-label={pausedAt ? 'Reprendre' : 'Pause'}
            >
              {pausedAt ? <Play size={26} color="#FFFFFF" /> : <Pause size={26} color="#FFFFFF" />}
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={finish}
              className="flex h-16 items-center gap-2 rounded-full px-6"
              style={{ backgroundColor: task.color }}
              aria-label="J'ai fini"
            >
              <Check size={22} color="#FFFFFF" />
              <span className="font-semibold text-white">J'ai fini</span>
            </motion.button>
          </div>
        )}

        {phase === 'done' && (
          <>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => void handleComplete()}
              className="rounded-full px-8 py-4"
              style={{ backgroundColor: task.color }}
            >
              <span className="font-bold text-white text-base">Marquer comme terminée</span>
            </motion.button>
            <button
              type="button"
              onClick={() => void handleCloseWithoutCompleting()}
              className="text-sm font-medium"
              style={{ color: '#8E8E93' }}
            >
              Fermer sans cocher
            </button>
          </>
        )}

        {phase === 'breathing' && (
          <button
            type="button"
            onClick={startRunning}
            className="text-sm font-medium"
            style={{ color: '#8E8E93' }}
          >
            Passer la respiration →
          </button>
        )}
      </div>
    </motion.div>
  );
}
