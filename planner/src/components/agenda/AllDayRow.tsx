// Tâche ou événement « toute la journée » : une ligne compacte pleine largeur, sans colonne d'heure
// ni bulle (le titre de section « Toute la journée » suffit). Pointillés pour un calendrier partagé.
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import type { TaskItem } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { playCompletionSound } from '@/lib/audio';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { setOverride } from '@/lib/prefs';

export function AllDayRow({ task, date, onOpen }: { task: TaskItem; date: string; onOpen: (t: TaskItem) => void }) {
  const toggle = useAppStore(s => s.toggleTaskComplete);
  const settings = useAppStore(s => s.settings);
  const { vibrateSuccess, vibrateLight } = useHaptics();
  const done = task.recurrence !== 'none' ? (task.completedDates ?? []).includes(date) : task.completed;
  const ics = task.source === 'calendar_ics';
  return (
    <motion.div whileTap={{ scale: 0.98 }} onClick={() => onOpen(task)}
      className="relative flex min-h-[44px] cursor-pointer select-none items-center gap-2.5 rounded-xl py-1.5 pl-3 pr-1"
      style={{
        backgroundColor: 'var(--bg-secondary)',
        boxShadow: `inset 3px 0 0 ${task.color}`,
        border: ics ? `1.5px dashed ${task.color}70` : '1px solid var(--border-subtle)',
      }}>
      <DynamicIcon name={task.icon} size={16} color={task.color} />
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold"
        style={{ color: done ? 'var(--text-secondary)' : 'var(--text-primary)', textDecoration: done ? 'line-through' : 'none' }}>
        {task.title}
      </span>
      <button type="button" aria-label={done ? 'Marquer comme non terminée' : 'Marquer comme terminée'}
        onClick={e => {
          e.stopPropagation();
          if (ics) setOverride(task.id, { done: !task.completed });
          if (!done) { vibrateSuccess(); if (settings.soundEnabled) playCompletionSound(settings.soundPreset); } else vibrateLight();
          void toggle(task.id, date);
        }}
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center">
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2"
          style={{ borderColor: task.color, backgroundColor: done ? task.color : 'transparent' }}>
          {done && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
        </span>
      </button>
    </motion.div>
  );
}
