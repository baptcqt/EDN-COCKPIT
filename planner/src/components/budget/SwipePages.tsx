// Pages côte à côte qu'on fait glisser du doigt. Un geste va SOIT sur le côté (changer de page),
// SOIT vers le haut/bas (faire défiler la page) : la direction est choisie au début du geste.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { useAxisSwipe } from '@/budget/useAxisSwipe';

export function SwipePages({ index, onChange, children }: { index: number; onChange: (i: number) => void; children: ReactNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const n = children.length;
  const state = useRef({ index, onChange, n });
  state.current = { index, onChange, n };

  const width = () => box.current?.clientWidth ?? window.innerWidth;
  const settle = (i: number) => animate(x, -i * width(), { type: 'spring', stiffness: 420, damping: 40 });

  useLayoutEffect(() => { x.set(-index * width()); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void settle(index); }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  useAxisSwipe(box, {
    onMove: dx => {
      const { index: i, n: total } = state.current;
      const edge = (i === 0 && dx > 0) || (i === total - 1 && dx < 0);
      x.set(-i * width() + (edge ? dx * 0.25 : dx));
    },
    onEnd: (dx, speed) => {
      const { index: i, n: total, onChange: go } = state.current;
      const next = dx < -60 || speed < -0.5 ? i + 1 : dx > 60 || speed > 0.5 ? i - 1 : i;
      const target = Math.max(0, Math.min(total - 1, next));
      if (target !== i) go(target); else void settle(i);
    },
  });

  return (
    <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
      <motion.div className="flex h-full" style={{ x, width: `${n * 100}%` }}>
        {children.map((c, i) => (
          <div key={i} className="h-full overflow-y-auto overflow-x-hidden scroll-touch pb-safe"
            style={{ width: `${100 / n}%`, overscrollBehavior: 'contain' }} aria-hidden={i !== index} inert={i !== index}>
            {c}
          </div>
        ))}
      </motion.div>
    </div>
  );
}
