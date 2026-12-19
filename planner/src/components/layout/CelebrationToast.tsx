// Petit bravo quand une tâche est finie en avance (rien en cas de retard).
// Disparaît seul au bout de 5 s, ou avec la croix.
import { useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { formatDuration } from '@/lib/dateUtils';
import { planAdvance, useOverflow } from '@/lib/overflow';

const DURATION_MS = 5000;
const DURATION_ACTION_MS = 9000;

export function CelebrationToast() {
  const celebration = useAppStore(state => state.celebration);
  const clearCelebration = useAppStore(state => state.clearCelebration);
  const tasks = useAppStore(state => state.tasks);
  const openOverflow = useOverflow(s => s.open);
  // Des tâches peuvent être rapprochées ? On propose de prendre de l'avance
  const task = celebration?.taskId ? tasks.find(t => t.id === celebration.taskId) : undefined;
  const canAdvance = useMemo(() => {
    if (!task || !celebration?.date || !task.startTime) return false;
    const d = new Date();
    return planAdvance(tasks, celebration.date, task, d.getHours() * 60 + d.getMinutes()).moves.length > 0;
  }, [task, tasks, celebration]);

  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(clearCelebration, canAdvance ? DURATION_ACTION_MS : DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [celebration, clearCelebration, canAdvance]);

  return (
    <div className="fixed top-safe left-0 right-0 z-[61] pointer-events-none px-4 pt-2">
      <AnimatePresence>
        {celebration && (
          <motion.div
            key={celebration.id}
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -24 }}
            role="status"
            className="pointer-events-auto mx-auto w-full max-w-md flex items-start gap-3 rounded-2xl px-4 py-3 shadow-2xl"
            style={{ backgroundColor: '#10B981' }}
          >
            <span className="text-2xl leading-none mt-0.5">🎉</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white">
                Finie avec {formatDuration(celebration.aheadMinutes)} d'avance !
              </p>
              <p className="text-xs text-white/90 line-clamp-1">{celebration.title}</p>
              {canAdvance && task && celebration.date ? (
                <button type="button" onClick={() => { openOverflow(task, celebration.date!, 0, 'advance'); clearCelebration(); }}
                  className="mt-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-bold" style={{ color: '#0E9F6E' }}>
                  Avancer la suite
                </button>
              ) : (
                <p className="text-xs text-white/80 mt-0.5">Ce temps est libéré dans ton agenda.</p>
              )}
            </div>
            <button
              type="button"
              onClick={clearCelebration}
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-black/15"
              aria-label="Fermer"
            >
              <X size={15} color="#FFFFFF" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
