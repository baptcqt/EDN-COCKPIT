// Version bureau : Échap ferme la feuille ou l'écran ouvert le plus récent (une seule à la fois)
import { useEffect, useRef } from 'react';

const stack: Array<{ current: () => void }> = [];
let bound = false;

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !stack.length) return;
  e.preventDefault();
  e.stopPropagation();
  stack[stack.length - 1].current();
}

export function useEscape(open: boolean, close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!open) return;
    if (!bound) { document.addEventListener('keydown', onKey); bound = true; }
    stack.push(ref);
    return () => { const i = stack.lastIndexOf(ref); if (i >= 0) stack.splice(i, 1); };
  }, [open]);
}

export const escapeOpen = () => stack.length > 0;
