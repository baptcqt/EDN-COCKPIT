// Glisser une activité vers la droite révèle « Regrouper » ; glisser jusqu'au bout lance la sélection.
// Le défilement vertical reste prioritaire (verrouillage de direction), comme dans la boîte de réception.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValue, useTransform, animate, type PanInfo } from 'framer-motion';
import { Layers } from 'lucide-react';
import { useHaptics } from '@/hooks/useHaptics';

const ACTION_WIDTH = 104;
const SPRING = { type: 'spring' as const, stiffness: 520, damping: 42 };

interface Props {
  id: string;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  disabled?: boolean;
  color: string;
  onTrigger: () => void;
  onTap: () => void;
  children: ReactNode;
}

export function SwipeToGroupRow({ id, openId, setOpenId, disabled, color, onTrigger, onTap, children }: Props) {
  const x = useMotionValue(0);
  const rowRef = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState(false);
  const draggedRef = useRef(false);
  const { vibrateLight, vibrateMedium } = useHaptics();

  const actionWidth = useTransform(x, v => Math.max(ACTION_WIDTH, v));
  const actionOpacity = useTransform(x, [0, 8, 40], [0, 0.6, 1]);
  const fullSwipeAt = () => (rowRef.current?.offsetWidth ?? 360) * 0.55;

  useEffect(() => {
    if ((openId !== id || disabled) && x.get() !== 0) animate(x, 0, SPRING);
  }, [openId, id, disabled, x]);

  useEffect(() => x.on('change', v => {
    const isArmed = v > fullSwipeAt();
    setArmed(prev => {
      if (isArmed && !prev) vibrateMedium();
      return isArmed;
    });
  }), [x, vibrateMedium]);

  const trigger = () => {
    animate(x, 0, SPRING);
    setOpenId(null);
    onTrigger();
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    window.setTimeout(() => { draggedRef.current = false; }, 0);
    const offset = x.get();
    if (offset > fullSwipeAt()) { trigger(); return; }
    if (offset > ACTION_WIDTH * 0.5 || info.velocity.x > 500) {
      animate(x, ACTION_WIDTH, SPRING);
      if (openId !== id) vibrateLight();
      setOpenId(id);
    } else {
      animate(x, 0, SPRING);
      if (openId === id) setOpenId(null);
    }
  };

  return (
    <div ref={rowRef} className="relative overflow-hidden rounded-2xl">
      <motion.div className="absolute inset-0 flex justify-start rounded-2xl" style={{ opacity: actionOpacity, backgroundColor: color }}>
        <motion.button type="button" style={{ width: actionWidth, backgroundColor: color }}
          className="flex h-full items-center justify-start" aria-label="Regrouper"
          onClick={e => { e.stopPropagation(); trigger(); }} tabIndex={openId === id ? 0 : -1}>
          <span className="flex w-[104px] flex-shrink-0 flex-col items-center justify-center gap-1 transition-transform"
            style={{ transform: armed ? 'scale(1.08)' : 'scale(1)' }}>
            <Layers size={20} color="#FFFFFF" />
            <span className="text-xs font-semibold text-white">Regrouper</span>
          </span>
        </motion.button>
      </motion.div>
      <motion.div
        style={{ x, touchAction: 'pan-y' }}
        drag={disabled ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 2000 }}
        dragElastic={{ left: 0.02, right: 0.05 }}
        dragMomentum={false}
        onDragStart={() => { draggedRef.current = true; }}
        onDragEnd={handleDragEnd}
        // Version bureau : clic droit révèle l'action (comme le glissement au doigt)
        onContextMenu={(e) => {
          if (disabled) return;
          e.preventDefault();
          animate(x, ACTION_WIDTH, SPRING);
          setOpenId(id);
        }}
        onClick={() => {
          if (draggedRef.current) return;
          if (openId === id) { animate(x, 0, SPRING); setOpenId(null); return; }
          if (openId) { setOpenId(null); return; }
          onTap();
        }}
        className="relative"
      >
        {children}
      </motion.div>
    </div>
  );
}
