// Histogramme tactile : aucun chiffre au-dessus des barres. On touche (ou on glisse le doigt sur)
// une barre : sa date et sa valeur s'affichent dans une pastille, sous la barre, sur l'axe des dates.
import { useLayoutEffect, useRef, useState } from 'react';
import { useHaptics } from '@/hooks/useHaptics';

export interface ChartPoint {
  key: string;
  /** Étiquette courte sous la barre (jour, semaine, mois) */
  axis: string;
  /** Date en toutes lettres, montrée au toucher */
  title: string;
  value: number | null;
  /** Barre empilée (ex. phases du sommeil), du bas vers le haut */
  stack?: { value: number; color: string }[];
}

/** Pas « rond » pour 3 repères au plus */
function niceStep(max: number, time: boolean) {
  const raw = max / 3;
  if (time) {
    const steps = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600];
    return steps.find(s => s >= raw) ?? Math.ceil(raw / 3600) * 3600;
  }
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => setW(el.clientWidth || 320);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const AXIS_RIGHT = 38;

export function TouchChart({ data, color, fmt, tickFmt, selected, onSelect, avg, time = false, height = 170, base }: {
  data: ChartPoint[]; color: string; fmt: (v: number) => string; tickFmt?: (v: number) => string;
  selected: number; onSelect: (i: number) => void;
  /** Ligne pointillée de la moyenne */
  avg?: number | null;
  time?: boolean; height?: number;
  /** Valeur basse de l'échelle (ex. coucher : pas de zéro) ; par défaut 0 */
  base?: number;
}) {
  const { vibrateLight } = useHaptics();
  const [wrap, W] = useWidth();
  const pill = useRef<HTMLDivElement>(null);
  const [pillW, setPillW] = useState(0);
  const pressed = useRef(false);

  const n = data.length;
  const plotW = Math.max(50, W - AXIS_RIGHT);
  const bw = plotW / Math.max(1, n);
  const top = 10;
  const H = height;
  const vals = data.map(d => d.value).filter((v): v is number => v !== null);
  const lo = base ?? 0;
  const max = Math.max(lo + 1e-9, ...vals);
  const step = niceStep(max - lo || 1, time);
  const ticks = [1, 2, 3].map(k => lo + k * step).filter(t => t <= max * 1.12 || t === lo + step);
  const yMax = Math.max(max, ticks[ticks.length - 1] ?? max);
  const y = (v: number) => H - ((H - top) * (v - lo)) / (yMax - lo || 1);
  const cx = (i: number) => i * bw + bw / 2;

  const sel = data[selected];
  const selX = cx(selected);
  useLayoutEffect(() => { setPillW(pill.current?.offsetWidth ?? 0); }, [selected, sel?.value, sel?.title, W]);
  const pillLeft = Math.min(Math.max(selX - pillW / 2, 0), Math.max(0, plotW + AXIS_RIGHT - pillW));

  const pick = (clientX: number, target: HTMLElement) => {
    const r = target.getBoundingClientRect();
    const raw = Math.min(n - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * n)));
    // Jours sans donnée : pas sélectionnables, on prend le jour avec donnée le plus proche
    let i = -1;
    for (let d = 0; d < n && i < 0; d++) {
      if (data[raw - d]?.value != null) i = raw - d;
      else if (data[raw + d]?.value != null) i = raw + d;
    }
    if (i >= 0 && i !== selected) { vibrateLight(); onSelect(i); }
  };

  // Étiquettes de l'axe : une sur deux ou trois si les barres sont serrées, sans jamais chevaucher la pastille
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 30))));
  const barW = Math.min(bw * 0.62, 26);

  return (
    <div ref={wrap} className="w-full select-none" style={{ WebkitUserSelect: 'none' }}>
      <div className="relative" style={{ height: H }}>
        <svg width={W} height={H} className="absolute inset-0 overflow-visible">
          {ticks.map(t => (
            <g key={t}>
              <line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke="var(--text-secondary)" strokeOpacity={0.14} />
              <text x={plotW + 6} y={y(t) + 3.5} fontSize={10} fill="var(--text-secondary)">{(tickFmt ?? fmt)(t)}</text>
            </g>
          ))}
          <line x1={0} x2={plotW} y1={H - 0.5} y2={H - 0.5} stroke="var(--text-secondary)" strokeOpacity={0.3} />
          {/* Colonne de la barre touchée */}
          {sel && <rect x={selected * bw + 1} y={0} width={bw - 2} height={H} rx={6} fill={color} fillOpacity={0.08} />}
          {data.map((d, i) => {
            if (d.value === null) return null;
            const isSel = i === selected;
            const x = cx(i) - barW / 2;
            const op = isSel ? 1 : 0.42;
            if (d.stack?.length) {
              let acc = lo;
              const total = d.stack.reduce((a, s) => a + s.value, 0) || 1;
              const scale = (d.value - lo) / total;
              return (
                <g key={d.key} opacity={op}>
                  {d.stack.map((s, k) => {
                    const h0 = acc; acc += s.value * scale;
                    const y1 = y(acc), y0 = y(h0);
                    return <rect key={k} x={x} y={y1} width={barW} height={Math.max(0, y0 - y1 - (k < d.stack!.length - 1 ? 1 : 0))} rx={k === d.stack!.length - 1 ? 3 : 1} fill={s.color} />;
                  })}
                </g>
              );
            }
            const h = Math.max(2, H - y(d.value));
            return <rect key={d.key} x={x} y={H - h} width={barW} height={h} rx={Math.min(5, barW / 3)} fill={color} opacity={op} />;
          })}
          {avg != null && avg > lo && (
            <g>
              <line x1={0} x2={plotW} y1={y(avg)} y2={y(avg)} stroke={color} strokeWidth={1.2} strokeDasharray="4 4" />
              <text x={plotW + 6} y={y(avg) - 3} fontSize={9} fontWeight={700} fill={color}>moy.</text>
            </g>
          )}
        </svg>
        {/* Zone de toucher : on peut glisser le doigt d'une barre à l'autre */}
        <div className="absolute inset-y-0 left-0" style={{ width: plotW, touchAction: 'pan-y' }}
          onPointerDown={e => { pressed.current = true; pick(e.clientX, e.currentTarget); }}
          onPointerMove={e => { if (pressed.current) pick(e.clientX, e.currentTarget); }}
          onPointerUp={() => { pressed.current = false; }} onPointerCancel={() => { pressed.current = false; }}
          onPointerLeave={() => { pressed.current = false; }} role="presentation" />
      </div>

      {/* Axe des dates, avec la pastille de la barre touchée */}
      <div className="relative mt-2 h-[30px]">
        {data.map((d, i) => {
          const x = cx(i);
          const hidden = (n - 1 - i) % every !== 0 || (pillW > 0 && x > pillLeft - 10 && x < pillLeft + pillW + 10);
          if (hidden) return null;
          return (
            <span key={d.key} className="absolute top-1.5 -translate-x-1/2 text-[10px] tabular-nums" style={{ left: x, color: 'var(--text-secondary)' }}>
              {d.axis}
            </span>
          );
        })}
        {sel && (
          <>
            <span className="absolute -top-[5px] h-0 w-0 -translate-x-1/2" style={{
              left: selX, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: `5px solid ${color}`,
            }} />
            <div ref={pill} className="absolute top-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] leading-none tabular-nums"
              style={{ left: pillLeft, backgroundColor: color, color: '#FFFFFF', boxShadow: `0 4px 14px ${color}55` }}>
              <span className="font-medium opacity-90">{sel.title.charAt(0).toUpperCase() + sel.title.slice(1)}</span>
              <span className="mx-1 opacity-60">·</span>
              <span className="font-bold">{sel.value === null ? 'pas de donnée' : fmt(sel.value)}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
