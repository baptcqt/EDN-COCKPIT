// Rail vertical de la timeline, dessiné une seule fois derrière les tuiles :
// trait plein, gris pour l'avenir, coloré (couleur d'accent, en dégradé) pour ce qui est passé.
// L'heure actuelle suit le rail dans la colonne des heures ; un fin trait horizontal part du point
// et passe sous les tuiles. Les bulles d'icônes sont opaques : point et trait passent dessous.
//
// Les tuiles indiquent leur créneau avec data-tl-start / data-tl-end (minutes) ; la position de
// « maintenant » est calculée entre le haut et le bas de la tuile en cours, au prorata du temps.
import { forwardRef, useLayoutEffect, useRef, useState } from 'react';
import { TL_BUBBLE, TL_PAD, TL_RAIL_X, TL_TIME_W } from './timeline';

interface Geo { top: number; bottom: number; nowY: number | null; labelY: number | null }


const pad = (n: number) => String(n).padStart(2, '0');

export const NowRail = forwardRef<HTMLDivElement, {
  /** Minutes depuis minuit ; null : jour sans « maintenant » (futur) ; Infinity : jour passé */
  nowMinutes: number | null;
  accent: string;
  /** Change quand le contenu de la timeline change (nouvelle mesure) */
  version: unknown;
}>(function NowRail({ nowMinutes, accent, version }, markerRef) {
  const [geo, setGeo] = useState<Geo | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // On mesure la liste qui contient le rail (son parent direct)
    const el = root.current?.parentElement;
    if (!el) return;
    // Position dans la liste SANS les transformations d'animation (offsetTop ignore les translations) :
    // pendant un changement de vue, les tuiles glissent et getBoundingClientRect donnerait des positions fausses
    const topIn = (node: HTMLElement) => {
      let t = 0, cur: HTMLElement | null = node;
      while (cur && cur !== el) { t += cur.offsetTop; cur = cur.offsetParent as HTMLElement | null; }
      return cur === el ? t : node.getBoundingClientRect().top - el.getBoundingClientRect().top;
    };
    const measure = () => {
      const BUBBLE_OFF = 4 + TL_BUBBLE / 2;   // centre de la bulle sous le haut de la ligne
      const BELOW = TL_BUBBLE / 2 + 7;         // point collé sous la bulle, sans la chevaucher
      const rows = [...el.querySelectorAll<HTMLElement>('[data-tl-start]')].map(n => {
        const top = topIn(n), h = n.offsetHeight;
        const kind = n.dataset.tlKind;
        const y0 = top + (kind === 'free' ? 0 : kind === 'line' ? h / 2 : BUBBLE_OFF);
        return { y0, y1: top + h, s: Number(n.dataset.tlStart), e: Number(n.dataset.tlEnd), bubble: !kind };
      });
      if (!rows.length) { setGeo(null); return; }
      const top = rows[0].y0;
      const bottom = Math.max(top, rows[rows.length - 1].y1 - 4);
      const now = nowMinutes;
      let nowY: number | null = null;
      if (now !== null) {
        nowY = top;
        for (const r of rows) {
          if (now < r.s) break;
          const y1 = Math.min(r.y1, bottom);
          if (now >= r.e) { nowY = Math.max(nowY, y1); continue; }
          if (!r.bubble) { nowY = r.y0 + ((y1 - r.y0) * (now - r.s)) / Math.max(1, r.e - r.s); break; }
          // Pile à l'heure : sous la bulle (c'est l'heure fixe qui passe en bleu) ;
          // dès +1 min : juste sous la bulle, puis une avancée à chaque minute
          if (now === r.s) { nowY = r.y0; break; }
          const from = r.y0 + BELOW;
          nowY = from + (Math.max(0, y1 - from) * (now - r.s - 1)) / Math.max(1, r.e - r.s - 1);
          break;
        }
      }
      const live = nowY !== null && Number.isFinite(now);
      // Heures fixes : celle qui est exactement maintenant passe en bleu (et remplace l'heure actuelle) ;
      // celles qui se trouveraient sous l'heure actuelle s'effacent, pour ne jamais rien superposer.
      el.style.setProperty('--tl-accent', accent);
      let hideNow = false;
      el.querySelectorAll<HTMLElement>('[data-tl-label]').forEach(l => {
        delete l.dataset.tlNow;
        l.style.visibility = '';
        if (!live || nowY === null) return;
        const [h, m] = (l.textContent ?? '').trim().split(':').map(Number);
        const c = topIn(l) + l.offsetHeight / 2;
        if (h * 60 + m === now && Math.abs(c - nowY) < 4) { l.dataset.tlNow = '1'; hideNow = true; }
        else if (Math.abs(c - nowY) < 15) l.style.visibility = 'hidden';
      });
      const labelY = hideNow ? null : nowY;
      setGeo(g => (g && g.top === top && g.bottom === bottom && g.nowY === nowY && g.labelY === labelY ? g : { top, bottom, nowY, labelY }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll('[data-tl-start]').forEach(n => ro.observe(n));
    // Sécurité : nouvelle mesure une fois les animations d'apparition terminées
    const timers = [250, 700].map(ms => window.setTimeout(measure, ms));
    return () => { ro.disconnect(); timers.forEach(clearTimeout); };
  }, [nowMinutes, version, accent]);

  if (!geo) return <div ref={root} className="hidden" />;
  const { top, bottom, nowY, labelY } = geo;
  const live = nowY !== null && nowMinutes !== null && Number.isFinite(nowMinutes);
  const fill = nowY === null ? 0 : nowY - top;
  return (
    <div ref={root} className="pointer-events-none absolute inset-0 z-0" aria-hidden>
      {/* Rail gris (avenir) */}
      <div className="absolute w-[2px] rounded-full" style={{ left: TL_RAIL_X - 1, top, height: bottom - top, backgroundColor: 'var(--text-secondary)', opacity: 0.22 }} />
      {/* Partie passée : dégradé qui s'illumine jusqu'à maintenant */}
      {fill > 0 && (
        <div className="absolute w-[3px] rounded-full transition-[height] duration-700" style={{
          left: TL_RAIL_X - 1.5, top, height: fill,
          background: `linear-gradient(to bottom, ${accent}30, ${accent}B0 70%, ${accent})`,
          boxShadow: live ? `0 0 8px ${accent}80` : undefined,
        }} />
      )}
      {live && (
        <>
          <div className="absolute h-2.5 w-2.5 rounded-full transition-[top] duration-700" style={{
            left: TL_RAIL_X - 5, top: nowY! - 5, backgroundColor: accent, boxShadow: `0 0 0 3px var(--bg-card), 0 0 10px ${accent}`,
          }} />
        </>
      )}
      {/* Repère pour faire défiler jusqu'à maintenant */}
      {nowY !== null && <div ref={markerRef} className="absolute h-px w-px" style={{ top: nowY, left: 0 }} />}
      {live && (
        labelY !== null && <span className="absolute z-[2] text-right text-[11px] font-bold tabular-nums transition-[top] duration-700"
          style={{ left: TL_PAD, width: TL_TIME_W, top: (labelY ?? nowY!) - 8, color: accent }}>
          {pad(Math.floor(nowMinutes! / 60))}:{pad(Math.floor(nowMinutes!) % 60)}
        </span>
      )}
    </div>
  );
});
