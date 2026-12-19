// Ligne façon iOS : glisser vers la gauche révèle « Supprimer » en rouge.
// Glisser loin (plus de la moitié de la ligne) supprime directement.
// Le scroll vertical reste prioritaire (verrouillage de direction).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValue, useTransform, animate, type PanInfo } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { useHaptics } from '@/hooks/useHaptics';

const ACTION_WIDTH = 92;
const SPRING = { type: 'spring' as const, stiffness: 520, damping: 42 };

interface Props {
  id: string;
  /** Ligne ouverte actuellement (une seule à la fois) */
  openId: string | null;
  setOpenId: (id: string | null) => void;
  disabled?: boolean;
  onDelete: () => void;
  onTap: () => void;
  children: ReactNode;
}

export function SwipeToDeleteRow({ id, openId, setOpenId, disabled, onDelete, onTap, children }: Props) {
  const x = useMotionValue(0);
  const rowRef = useRef<HTMLDivElement>(null);
  const [armed, setArmed] = useState(false);
  const draggedRef = useRef(false);
  const { vibrateLight, vibrateMedium } = useHaptics();

  // Le bouton rouge s'élargit avec le doigt
  const actionWidth = useTransform(x, v => Math.max(ACTION_WIDTH, -v));
  const actionOpacity = useTransform(x, [-40, -8, 0], [1, 0.6, 0]);

  const fullSwipeAt = () => (rowRef.current?.offsetWidth ?? 360) * 0.55;

  // Fermer quand une autre ligne s'ouvre, ou en mode sélection
  useEffect(() => {
    if ((openId !== id || disabled) && x.get() !== 0) animate(x, 0, SPRING);
  }, [openId, id, disabled, x]);

  useEffect(() => x.on('change', v => {
    const isArmed = -v > fullSwipeAt();
    setArmed(prev => {
      if (isArmed && !prev) vibrateMedium();
      return isArmed;
    });
  }), [x, vibrateMedium]);

  // Version bureau : clic droit révèle « Supprimer » ; touche Suppr sur la ligne survolée la supprime
  const hoverRef = useRef(false);
  const removeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled || !hoverRef.current || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      removeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [disabled]);

  const remove = () => {
    const width = rowRef.current?.offsetWidth ?? 360;
    animate(x, -width - 40, { duration: 0.18, ease: 'easeIn' }).then(() => onDelete());
  };

  removeRef.current = remove;

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    window.setTimeout(() => { draggedRef.current = false; }, 0);
    const offset = x.get();
    if (-offset > fullSwipeAt()) {
      remove();
      return;
    }
    if (-offset > ACTION_WIDTH * 0.5 || info.velocity.x < -500) {
      animate(x, -ACTION_WIDTH, SPRING);
      if (openId !== id) vibrateLight();
      setOpenId(id);
    } else {
      animate(x, 0, SPRING);
      if (openId === id) setOpenId(null);
    }
  };

  return (
    <div ref={rowRef} className="relative overflow-hidden rounded-2xl"
      onMouseEnter={() => { hoverRef.current = true; }} onMouseLeave={() => { hoverRef.current = false; }}
      title={disabled ? undefined : 'Clic droit ou Suppr : supprimer'}>
      {/* Action révélée derrière la ligne */}
      <motion.div
        className="absolute inset-0 flex justify-end rounded-2xl"
        style={{ opacity: actionOpacity, backgroundColor: '#FF3B30' }}
      >
        <motion.button
          type="button"
          style={{ width: actionWidth, backgroundColor: '#FF3B30' }}
          className="flex h-full items-center justify-end"
          onClick={(e) => { e.stopPropagation(); remove(); }}
          aria-label="Supprimer"
          tabIndex={openId === id ? 0 : -1}
        >
          <span
            className="flex w-[92px] flex-shrink-0 flex-col items-center justify-center gap-1 transition-transform"
            style={{ transform: armed ? 'scale(1.08)' : 'scale(1)' }}
          >
            <Trash2 size={20} color="#FFFFFF" />
            <span className="text-xs font-semibold text-white">Supprimer</span>
          </span>
        </motion.button>
      </motion.div>

      <motion.div
        style={{ x, touchAction: 'pan-y' }}
        drag={disabled ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: -2000, right: 0 }}
        dragElastic={{ left: 0.05, right: 0.02 }}
        dragMomentum={false}
        onDragStart={() => { draggedRef.current = true; }}
        onDragEnd={handleDragEnd}
        onContextMenu={(e) => {
          if (disabled) return;
          e.preventDefault();
          animate(x, -ACTION_WIDTH, SPRING);
          setOpenId(id);
        }}
        onClick={() => {
          if (draggedRef.current) return;
          if (openId === id) { animate(x, 0, SPRING); setOpenId(null); return; }
          if (openId) { setOpenId(null); return; } // un tap ailleurs referme la ligne ouverte
          onTap();
        }}
        className="relative"
      >
        {children}
      </motion.div>
    </div>
  );
}
