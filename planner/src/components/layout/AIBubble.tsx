// Bulle IA flottante : on la déplace du doigt, elle se range contre le bord le plus proche.
import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, animate } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';

const SIZE = 44;
const LS_KEY = 'planneros:ai-bubble';
const MARGIN = 12;

function bounds() {
  const w = Math.min(window.innerWidth, 448);
  return { w, h: window.innerHeight, left: (window.innerWidth - w) / 2 };
}

export function AIBubble() {
  const { activeTab, setActiveTab, visible, accent } = useAppStore(useShallow(s => ({
    activeTab: s.activeTab, setActiveTab: s.setActiveTab, visible: s.settings.aiAssistantVisible && !!s.settings.labsEnabled, accent: s.settings.accentColor,
  })));
  const { vibrateLight } = useHaptics();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [ready, setReady] = useState(false);
  // Pendant le défilement, la bulle s'efface presque pour laisser lire ce qui est dessous
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    let t = 0;
    const on = () => { setScrolling(true); window.clearTimeout(t); t = window.setTimeout(() => setScrolling(false), 700); };
    document.addEventListener('scroll', on, { capture: true, passive: true });
    return () => { document.removeEventListener('scroll', on, { capture: true }); window.clearTimeout(t); };
  }, []);
  const dragged = useRef(false);

  // Position enregistrée : côté (gauche/droite) + hauteur en proportion de l'écran
  useEffect(() => {
    const { w, h, left } = bounds();
    let saved: { side: 'left' | 'right'; ratio: number } = { side: 'right', ratio: 0.72 };
    try { saved = { ...saved, ...JSON.parse(localStorage.getItem(LS_KEY) ?? '{}') }; } catch { /* ignore */ }
    x.set(saved.side === 'left' ? left + MARGIN : left + w - SIZE - MARGIN);
    y.set(Math.min(h - SIZE - 110, Math.max(70, saved.ratio * h)));
    setReady(true);
  }, [x, y]);

  if (!visible || activeTab === 'ai' || !ready) return null;

  const onDragEnd = () => {
    const { w, h, left } = bounds();
    const side = x.get() + SIZE / 2 < left + w / 2 ? 'left' : 'right';
    const ty = Math.min(h - SIZE - 110, Math.max(70, y.get()));
    void animate(x, side === 'left' ? left + MARGIN : left + w - SIZE - MARGIN, { type: 'spring', stiffness: 500, damping: 35 });
    void animate(y, ty, { type: 'spring', stiffness: 500, damping: 35 });
    try { localStorage.setItem(LS_KEY, JSON.stringify({ side, ratio: ty / h })); } catch { /* ignore */ }
    setTimeout(() => { dragged.current = false; }, 50);
  };

  return (
    <motion.button
      type="button"
      aria-label="Assistant IA"
      drag dragMomentum={false}
      onDragStart={() => { dragged.current = true; }}
      onDragEnd={onDragEnd}
      onClick={() => { if (dragged.current) return; vibrateLight(); setActiveTab('ai'); }}
      whileTap={{ scale: 0.9 }}
      animate={{ opacity: scrolling ? 0.2 : 0.92 }}
      transition={{ duration: 0.2 }}
      className="fixed left-0 top-0 z-30 flex items-center justify-center rounded-full touch-none"
      style={{
        x, y, width: SIZE, height: SIZE,
        background: `linear-gradient(135deg, ${accent}, #BF5AF2)`,
        boxShadow: `0 6px 20px ${accent}55`,
      }}
    >
      <Sparkles size={20} color="#FFFFFF" strokeWidth={2.2} />
    </motion.button>
  );
}
