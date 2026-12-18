// Geste au doigt qui va SOIT sur le côté, SOIT vers le haut/bas : la direction est choisie
// dans les premiers millimètres. Sur le côté, le défilement vertical est bloqué pendant le geste.
import { useEffect, useRef, type RefObject } from 'react';

export function useAxisSwipe(ref: RefObject<HTMLElement | null>, handlers: {
  onMove: (dx: number) => void;
  /** speed : px/ms, négatif vers la gauche */
  onEnd: (dx: number, speed: number) => void;
}) {
  const h = useRef(handlers);
  h.current = handlers;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let sx = 0, sy = 0, t0 = 0, lock: 'x' | 'y' | null = null;
    let skip = false;
    const start = (e: TouchEvent) => {
      // Un élément qui gère son propre glissement (ex. carrousel) garde le geste pour lui
      const target = e.target as Element | null;
      const own = target?.closest?.('[data-own-swipe]');
      skip = (!!own && own !== el && el.contains(own)) || inHorizontalScroller(target, el);
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; t0 = Date.now(); lock = null;
    };
    const move = (e: TouchEvent) => {
      if (skip) return;
      const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
      if (!lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
      if (lock !== 'x') return;
      e.preventDefault();
      h.current.onMove(dx);
    };
    const end = (e: TouchEvent) => {
      if (skip || lock !== 'x') return;
      const dx = e.changedTouches[0].clientX - sx;
      lock = null;
      h.current.onEnd(dx, dx / Math.max(1, Date.now() - t0));
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end);
    };
  }, [ref]);
}

/**
 * Le doigt est-il posé dans une zone qui défile sur le côté (rangée de comptes, puces…) ?
 * Si oui, le geste horizontal lui revient : sinon il changerait de page au lieu de faire défiler la rangée.
 */
function inHorizontalScroller(target: Element | null, stop: HTMLElement) {
  for (let n = target; n && n !== stop; n = n.parentElement) {
    if (!(n instanceof HTMLElement) || n.scrollWidth <= n.clientWidth + 1) continue;
    const ox = getComputedStyle(n).overflowX;
    if (ox === 'auto' || ox === 'scroll') return true;
  }
  return false;
}
