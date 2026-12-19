// Swipe horizontal sur la timeline pour passer au jour précédent / suivant.
// Le scroll vertical reste prioritaire : le geste n'est pris en compte que s'il
// est nettement horizontal dès le départ (verrouillage de direction). Une fois
// le sens choisi, l'autre est bloqué : la feuille ne part jamais en diagonale.
import { useEffect, type RefObject } from 'react';

const LOCK_DISTANCE = 10;   // px avant de décider la direction du geste
const H_RATIO = 2;          // horizontal doit dominer 2:1 le vertical
const COMMIT_DISTANCE = 70; // px pour valider
const COMMIT_VELOCITY = 0.5; // px/ms (swipe rapide)

export function useDaySwipe(
  ref: RefObject<HTMLElement | null>,
  onSwipe: (direction: 1 | -1) => void
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let startX = 0, startY = 0, startT = 0, dx = 0;
    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let suppressClickUntil = 0;

    const setOffset = (px: number, animate: boolean) => {
      el.style.transition = animate ? 'transform 180ms ease-out, opacity 180ms ease-out' : 'none';
      el.style.transform = px ? `translateX(${px}px)` : '';
      el.style.opacity = px ? String(Math.max(0.5, 1 - Math.abs(px) / 400)) : '';
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) { mode = 'idle'; return; }
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [data-no-day-swipe]')) { mode = 'idle'; return; }
      const t = e.touches[0];
      startX = t.clientX; startY = t.clientY; startT = performance.now(); dx = 0;
      mode = 'pending';
    };

    const onMove = (e: TouchEvent) => {
      if (mode === 'idle' || mode === 'vertical') return;
      const t = e.touches[0];
      const mx = t.clientX - startX, my = t.clientY - startY;
      if (mode === 'pending') {
        if (Math.abs(mx) < LOCK_DISTANCE && Math.abs(my) < LOCK_DISTANCE) return;
        mode = Math.abs(mx) > Math.abs(my) * H_RATIO ? 'horizontal' : 'vertical';
        if (mode === 'vertical') return;
      }
      // Geste horizontal : on bloque le défilement vertical (un seul sens à la fois)
      if (e.cancelable) e.preventDefault();
      dx = mx;
      setOffset(dx * 0.6, false);
    };

    const onEnd = () => {
      if (mode !== 'horizontal') { mode = 'idle'; return; }
      mode = 'idle';
      const velocity = Math.abs(dx) / Math.max(1, performance.now() - startT);
      if (Math.abs(dx) >= COMMIT_DISTANCE || (Math.abs(dx) > 30 && velocity > COMMIT_VELOCITY)) {
        const direction: 1 | -1 = dx < 0 ? 1 : -1; // vers la gauche = jour suivant
        suppressClickUntil = Date.now() + 350;
        setOffset(dx < 0 ? -120 : 120, true);
        window.setTimeout(() => {
          onSwipe(direction);
          navigator.vibrate?.(8);
          setOffset(dx < 0 ? 80 : -80, false);
          requestAnimationFrame(() => requestAnimationFrame(() => setOffset(0, true)));
        }, 150);
      } else {
        setOffset(0, true);
      }
    };

    // Évite qu'un swipe se termine par un tap involontaire sur une tâche
    const onClickCapture = (e: MouseEvent) => {
      if (Date.now() < suppressClickUntil) { e.stopPropagation(); e.preventDefault(); }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('click', onClickCapture, true);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('click', onClickCapture, true);
    };
  }, [ref, onSwipe]);
}
