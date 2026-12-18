// Bandeau « Ajouté · Courses · 12 € — Annuler » après une saisie ou une suppression (5 s).
import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useUndo } from '@/budget/useUndo';
import { useHaptics } from '@/hooks/useHaptics';

export function UndoToast({ accent }: { accent: string }) {
  const { item, clear } = useUndo();
  const { vibrateLight } = useHaptics();
  useEffect(() => {
    if (!item) return;
    const t = setTimeout(clear, 5000);
    return () => clearTimeout(t);
  }, [item, clear]);
  return (
    <AnimatePresence>
      {item && (
        <motion.div key={item.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
          className="fixed inset-x-4 z-[120] flex items-center gap-3 rounded-2xl px-4 py-3 shadow-lg"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + 96px)', backgroundColor: 'var(--bg-elevated, #2C2C2E)', border: '1px solid var(--border-subtle)' }}
          role="status">
          <span className="min-w-0 flex-1 truncate text-[15px]" style={{ color: 'var(--text-primary)' }}>{item.label}</span>
          <button type="button" onClick={() => { vibrateLight(); item.run(); clear(); }} className="flex-shrink-0 text-[15px] font-bold" style={{ color: accent }}>Annuler</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
