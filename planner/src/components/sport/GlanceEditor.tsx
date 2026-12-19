// Choix des tuiles « coup d'œil ».
// Maintenir une tuile puis la glisser : la ranger ailleurs, ou la poser sur le banc pour la retirer.
// Toucher une tuile du banc : l'ajouter. Le reste de l'écran défile normalement.
import { useEffect, useRef, useState } from 'react';
import { useEscape } from '@/hooks/useEscape';
import { AnimatePresence, motion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { GLANCE_TILES, GROUPS, tileById, type GlanceCtx } from '@/sport/glance';
import { GlanceTileView } from './GlanceTile';
import { useHaptics } from '@/hooks/useHaptics';

const MAX_SHOWN = 40;
const HOLD_MS = 250;

interface Press {
  id: string; from: 'shown' | 'bench'; sx: number; sy: number; dx: number; dy: number; w: number; h: number;
  armed: boolean; timer: number | null; el: HTMLElement; pointerId: number;
}
type Target = { kind: 'bench' } | { kind: 'shown'; index: number } | null;

export function GlanceEditor({ open, onClose, ctx }: { open: boolean; onClose: () => void; ctx: GlanceCtx }) {
  const { accent, code } = useAppStore(useShallow(s => ({ accent: s.settings.accentColor, code: s.settings.syncCode })));
  const { glance, updatePlan } = useSportStore(useShallow(s => ({ glance: s.plan.glance, updatePlan: s.updatePlan })));
  const { vibrateLight, vibrateMedium } = useHaptics();
  const press = useRef<Press | null>(null);
  useEscape(open, onClose);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; w: number; h: number } | null>(null);
  const [target, setTarget] = useState<Target>(null);
  const tileRefs = useRef(new Map<string, HTMLDivElement>());
  const benchRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const shown = glance.filter(id => tileById(id));
  const save = (list: string[]) => updatePlan({ glance: list.slice(0, MAX_SHOWN) }, code);

  // Pendant un glisser-déposer, on bloque le défilement de la page
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const block = (e: TouchEvent) => { if (press.current?.armed) e.preventDefault(); };
    el.addEventListener('touchmove', block, { passive: false });
    return () => el.removeEventListener('touchmove', block);
  }, [open]);

  const findTarget = (x: number, y: number, dragId: string): Target => {
    const b = benchRef.current?.getBoundingClientRect();
    if (b && y >= b.top) return { kind: 'bench' };
    const others = shown.filter(id => id !== dragId);
    for (let i = 0; i < others.length; i++) {
      const r = tileRefs.current.get(others[i])?.getBoundingClientRect();
      if (!r) continue;
      if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) return { kind: 'shown', index: i };
    }
    return { kind: 'shown', index: others.length };
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>, id: string, from: 'shown' | 'bench') => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const p: Press = {
      id, from, sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height,
      armed: false, timer: null, el, pointerId: e.pointerId,
    };
    p.timer = window.setTimeout(() => {
      if (press.current !== p) return;
      p.armed = true;
      try { el.setPointerCapture(p.pointerId); } catch { /* ignoré */ }
      vibrateMedium();
      setDrag({ id, x: p.sx, y: p.sy, dx: p.dx, dy: p.dy, w: p.w, h: p.h });
      setTarget(findTarget(p.sx, p.sy, id));
    }, HOLD_MS);
    press.current = p;
  };

  const onMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p) return;
    if (!p.armed) {
      // Le doigt bouge avant l'appui long : c'est un défilement
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) { if (p.timer) window.clearTimeout(p.timer); press.current = null; }
      return;
    }
    setDrag(d => d && { ...d, x: e.clientX, y: e.clientY });
    setTarget(findTarget(e.clientX, e.clientY, p.id));
  };

  const onUp = () => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.timer) window.clearTimeout(p.timer);
    if (!p.armed) {
      if (p.from === 'bench' && shown.length < MAX_SHOWN) { vibrateLight(); save([...shown, p.id]); }
    } else if (target?.kind === 'bench') {
      if (p.from === 'shown') { vibrateMedium(); save(shown.filter(id => id !== p.id)); }
    } else if (target?.kind === 'shown') {
      const list = shown.filter(id => id !== p.id);
      list.splice(target.index, 0, p.id);
      vibrateMedium();
      save(list);
    }
    setDrag(null);
    setTarget(null);
  };

  const others = drag ? shown.filter(id => id !== drag.id) : shown;
  const insertBefore = target?.kind === 'shown' ? others[target.index] : undefined;
  const insertAtEnd = target?.kind === 'shown' && target.index >= others.length;
  const handlers = (id: string, from: 'shown' | 'bench') => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => onDown(e, id, from),
    onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={rootRef}
          initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 400, damping: 38 }}
          className="fixed inset-0 z-[60] mx-auto flex max-w-3xl flex-col"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          <div className="flex flex-shrink-0 items-center justify-between px-4 pt-safe pt-4 pb-2">
            <h1 className="text-[24px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Coup d'œil</h1>
            <button type="button" onClick={onClose} className="rounded-full px-4 py-1.5 text-sm font-semibold text-white"
              style={{ backgroundColor: accent }}>OK</button>
          </div>
          <p className="px-4 pb-3 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Maintiens une tuile puis glisse-la pour la ranger, ou pose-la sur le banc pour la retirer.
          </p>

          <div className="flex-1 overflow-y-auto scroll-touch">
            <div className="px-4">
              <div ref={gridRef}>
                {[{ title: 'Toujours visibles', from: 0, to: 3 }, { title: 'Dans « Voir plus »', from: 3, to: MAX_SHOWN }].map(sec => (
                  <div key={sec.title} className="mb-3">
                    <p className="pb-2 text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>{sec.title}</p>
                    <div className="grid min-h-[72px] grid-cols-3 gap-2">
                      {shown.slice(sec.from, sec.to).map(id => (
                        <div key={id} ref={el => { if (el) tileRefs.current.set(id, el); else tileRefs.current.delete(id); }}
                          style={{ touchAction: drag ? 'none' : 'pan-y' }} {...handlers(id, 'shown')}>
                          <GlanceTileView id={id} ctx={ctx} dim={drag?.id === id} ring={insertBefore === id ? accent : undefined} />
                        </div>
                      ))}
                      {sec.from === 3 && insertAtEnd && <div className="h-[72px] rounded-2xl" style={{ border: `1.5px dashed ${accent}` }} />}
                      {shown.slice(sec.from, sec.to).length === 0 && !drag && (
                        <div className="col-span-3 flex h-[72px] items-center justify-center rounded-2xl text-xs"
                          style={{ border: '1.5px dashed var(--border-subtle)', color: 'var(--text-secondary)' }}>
                          Touche une tuile du banc pour l'ajouter
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Le banc : tout ce qu'on peut afficher, par thème */}
            <div ref={benchRef} className="mt-5 min-h-[50%] rounded-t-[28px] px-4 pt-4 pb-32 transition-colors"
              style={{
                backgroundColor: target?.kind === 'bench' ? `${accent}26` : 'var(--bg-card)',
                boxShadow: target?.kind === 'bench' ? `inset 0 0 0 2px ${accent}` : undefined,
              }}>
              <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Banc</p>
              {GROUPS.map(group => {
                const list = GLANCE_TILES.filter(t => t.group === group.id && !shown.includes(t.id));
                if (!list.length) return null;
                return (
                  <div key={group.id} className="mt-3">
                    <p className="flex items-center gap-1.5 pb-2 text-xs font-semibold uppercase" style={{ color: group.color }}>
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: group.color }} />{group.label}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {list.map(t => (
                        <div key={t.id} style={{ touchAction: drag ? 'none' : 'pan-y' }} {...handlers(t.id, 'bench')}>
                          <GlanceTileView id={t.id} ctx={ctx} bench dim={drag?.id === t.id} />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {shown.length === GLANCE_TILES.length && (
                <p className="py-4 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>Tout est affiché.</p>
              )}
            </div>
          </div>

          {/* Tuile qui suit le doigt */}
          {drag && (
            <div className="pointer-events-none fixed z-[70]" style={{
              left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, height: drag.h,
              transform: 'scale(1.06)', filter: 'drop-shadow(0 10px 20px rgba(0,0,0,0.45))',
            }}>
              <GlanceTileView id={drag.id} ctx={ctx} />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
