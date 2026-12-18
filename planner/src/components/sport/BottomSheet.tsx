// Feuille qui monte du bas, même allure que la feuille de l'Agenda (coins arrondis, poignée).
// Se ferme en glissant la poignée vers le bas, ou en touchant le fond.
import { useEffect, useState, type ReactNode } from 'react';
import { useEscape } from '@/hooks/useEscape';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';

/** Deux hauteurs de feuille pour toute l'app : grande (contenu riche) et compacte (question, petit choix).
 *  Toujours la même hauteur à l'ouverture ; jamais sous la barre d'état. */
export const SHEET_LARGE = 'min(92dvh, calc(100dvh - env(safe-area-inset-top) - 24px))';
export const SHEET_COMPACT = '60dvh';

export function BottomSheet({ open, onClose, children, header, size = 'large', z = 50, scroll = true }: {
  open: boolean; onClose: () => void; children: ReactNode; z?: number;
  /** large : grande feuille (par défaut) ; compact : question ou petit choix */
  size?: 'large' | 'compact';
  /** false : le contenu gère lui-même son défilement (ex. pages qu'on fait glisser) */
  scroll?: boolean;
  /** En-tête (titre…) : on peut aussi le tirer vers le bas pour fermer */
  header?: ReactNode;
}) {
  const controls = useDragControls();
  const height = size === 'compact' ? SHEET_COMPACT : SHEET_LARGE;
  const kb = useKeyboardInset(open);
  useEscape(open, onClose);
  // Rendu à la racine de la page : rien (défilement, barre d'onglets) ne peut la couper
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="desk-veil fixed inset-0 bg-black/60" style={{ zIndex: z }}
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 400, damping: 38 }}
            drag="y" dragListener={false} dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.9 }}
            onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 600) onClose(); }}
            className="desk-sheet fixed bottom-0 left-0 right-0 mx-auto max-w-md flex flex-col overflow-hidden rounded-t-[28px]"
            style={{
              backgroundColor: 'var(--bg-card)', zIndex: z + 1,
              // Clavier ouvert : la feuille se pose juste au-dessus et rétrécit (sans pousser la page vers le haut)
              bottom: kb ? kb.inset : 0,
              maxHeight: kb ? `min(${height}, ${kb.height - 8}px)` : height,
              height: kb ? `min(${height}, ${kb.height - 8}px)` : height,
            }}
            role="dialog"
          >
            {/* Poignée et en-tête : on les tire vers le bas pour fermer */}
            <div
              className="flex-shrink-0 cursor-grab"
              style={{ touchAction: 'none' }}
              onPointerDown={e => controls.start(e)}
            >
              <div className="flex justify-center pt-2.5 pb-3">
                <div className="h-1 w-10 rounded-full opacity-25" style={{ backgroundColor: 'var(--text-secondary)' }} />
              </div>
              {header}
            </div>
            <div className={scroll ? 'flex-1 overflow-y-auto scroll-touch pb-safe' : 'flex min-h-0 flex-1 flex-col overflow-hidden'}>{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Hauteur du clavier iOS/Android ouvert (null s'il est fermé) */
function useKeyboardInset(active: boolean) {
  const [kb, setKb] = useState<{ inset: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    let wasOpen = false;
    const update = () => {
      const inset = window.innerHeight - vv.height - vv.offsetTop;
      if (inset > 80 || (vv.offsetTop > 0 && window.innerHeight - vv.height > 80)) {
        // iOS fait défiler toute la page pour montrer le champ : on l'en empêche, la feuille s'adapte
        if (vv.offsetTop > 0 || window.scrollY > 0) window.scrollTo(0, 0);
        setKb({ inset: Math.max(0, window.innerHeight - vv.height), height: vv.height });
        if (!wasOpen) {
          wasOpen = true;
          // Amène le champ au milieu de la zone qui défile dans la feuille (sans toucher à la page)
          setTimeout(() => {
            const el = document.activeElement as HTMLElement | null;
            let box = el?.parentElement ?? null;
            while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
            if (el && box) {
              const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
              box.scrollBy({ top: r.top - b.top - b.height / 2 + r.height / 2, behavior: 'smooth' });
            }
          }, 80);
        }
      } else { wasOpen = false; setKb(null); }
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); setKb(null); };
  }, [active]);
  return kb;
}
