// Version bureau : vrai quand la fenêtre est assez large pour afficher plusieurs colonnes côte à côte
import { useEffect, useState } from 'react';

export function useWide(minPx = 1000) {
  const q = `(min-width: ${minPx}px)`;
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return wide;
}
