// Régularité du sommeil (comme Garmin Connect) : une barre verticale par nuit, du coucher (en haut)
// au lever (en bas) ; trait plein = coucher moyen, pointillés = lever moyen.
// Même principe que TouchChart : aucun chiffre sur les barres, on touche (ou on glisse le doigt) et
// la date avec les heures s'affiche dans une pastille sur l'axe ; les nuits sans donnée ne se touchent pas.
import { useLayoutEffect, useRef, useState } from 'react';
import { useHaptics } from '@/hooks/useHaptics';
import { fmtBed } from '@/sport/glance';

export interface SchedulePoint {
  key: string; axis: string; title: string;
  /** Minutes après 18 h : coucher et lever (null : pas de donnée) */
  bed: number | null; wake: number | null;
}

const AXIS_RIGHT = 38;
const H = 190;
const TOP = 8;

export function SleepScheduleChart({ data, color, selected, onSelect, avgBed, avgWake }: {
  data: SchedulePoint[]; color: string; selected: number; onSelect: (i: number) => void;
  avgBed: number | null; avgWake: number | null;
}) {
  const { vibrateLight } = useHaptics();
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(320);
  const [pillW, setPillW] = useState(0);
  const pressed = useRef(false);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const set = () => setW(el.clientWidth || 320);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = data.length;
  const plotW = Math.max(50, W - AXIS_RIGHT);
  const bw = plotW / Math.max(1, n);
  const cx = (i: number) => i * bw + bw / 2;
  const has = data.map(d => d.bed !== null && d.wake !== null);
  const beds = data.filter((_, i) => has[i]).map(d => d.bed!);
  const wakes = data.filter((_, i) => has[i]).map(d => d.wake!);
  // Échelle : de l'heure pleine avant le coucher le plus tôt à celle après le lever le plus tard
  const lo = beds.length ? Math.floor((Math.min(...beds) - 30) / 60) * 60 : 4 * 60;
  const hi = wakes.length ? Math.ceil((Math.max(...wakes) + 30) / 60) * 60 : 15 * 60;
  const y = (m: number) => TOP + ((H - TOP) * (m - lo)) / Math.max(60, hi - lo);
  const step = hi - lo > 9 * 60 ? 180 : 120;
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
  const hourLabel = (m: number) => `${String((Math.round(m / 60) + 18) % 24).padStart(2, '0')} h`;

  const sel = data[selected];
  const selX = cx(selected);
  useLayoutEffect(() => { setPillW(pill.current?.offsetWidth ?? 0); }, [selected, W]);
  const pillLeft = Math.min(Math.max(selX - pillW / 2, 0), Math.max(0, plotW + AXIS_RIGHT - pillW));
  const barW = Math.min(bw * 0.42, 12);

  const pick = (clientX: number, target: HTMLElement) => {
    const r = target.getBoundingClientRect();
    const raw = Math.min(n - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * n)));
    let i = -1;
    for (let d = 0; d < n && i < 0; d++) {
      if (has[raw - d]) i = raw - d;
      else if (has[raw + d]) i = raw + d;
    }
    if (i >= 0 && i !== selected) { vibrateLight(); onSelect(i); }
  };
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 30))));

  return (
    <div ref={wrap} className="w-full select-none" style={{ WebkitUserSelect: 'none' }}>
      <div className="relative" style={{ height: H + 4 }}>
        <svg width={W} height={H + 4} className="absolute inset-0 overflow-visible">
          {ticks.map(t => (
            <g key={t}>
              <line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke="var(--text-secondary)" strokeOpacity={0.14} />
              <text x={plotW + 6} y={y(t) + 3.5} fontSize={10} fill="var(--text-secondary)">{hourLabel(t)}</text>
            </g>
          ))}
          {sel && has[selected] && <rect x={selected * bw + 1} y={0} width={bw - 2} height={H + 4} rx={6} fill={color} fillOpacity={0.08} />}
          {data.map((d, i) => has[i] && (
            <rect key={d.key} x={cx(i) - barW / 2} y={y(d.bed!)} width={barW} height={Math.max(4, y(d.wake!) - y(d.bed!))}
              rx={barW / 2} fill={color} opacity={i === selected ? 1 : 0.45} />
          ))}
          {avgBed !== null && <line x1={0} x2={plotW} y1={y(avgBed)} y2={y(avgBed)} stroke="var(--text-primary)" strokeWidth={1.6} />}
          {avgWake !== null && <line x1={0} x2={plotW} y1={y(avgWake)} y2={y(avgWake)} stroke="var(--text-primary)" strokeWidth={1.6} strokeDasharray="5 4" />}
        </svg>
        <div className="absolute inset-y-0 left-0" style={{ width: plotW, touchAction: 'pan-y' }}
          onPointerDown={e => { pressed.current = true; pick(e.clientX, e.currentTarget); }}
          onPointerMove={e => { if (pressed.current) pick(e.clientX, e.currentTarget); }}
          onPointerUp={() => { pressed.current = false; }} onPointerCancel={() => { pressed.current = false; }}
          onPointerLeave={() => { pressed.current = false; }} role="presentation" />
      </div>

      <div className="relative mt-2 h-[30px]">
        {data.map((d, i) => {
          const x = cx(i);
          if ((n - 1 - i) % every !== 0 || (pillW > 0 && x > pillLeft - 10 && x < pillLeft + pillW + 10)) return null;
          return <span key={d.key} className="absolute top-1.5 -translate-x-1/2 text-[10px] tabular-nums" style={{ left: x, color: 'var(--text-secondary)' }}>{d.axis}</span>;
        })}
        {sel && has[selected] && (
          <>
            <span className="absolute -top-[5px] h-0 w-0 -translate-x-1/2" style={{ left: selX, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: `5px solid ${color}` }} />
            <div ref={pill} className="absolute top-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] leading-none tabular-nums"
              style={{ left: pillLeft, backgroundColor: color, color: '#FFFFFF', boxShadow: `0 4px 14px ${color}55` }}>
              <span className="font-medium opacity-90">{sel.title.charAt(0).toUpperCase() + sel.title.slice(1)}</span>
              <span className="mx-1 opacity-60">·</span>
              <span className="font-bold">{fmtBed(sel.bed!)} → {fmtBed(sel.wake!)}</span>
            </div>
          </>
        )}
      </div>

      {/* Légende, comme Garmin */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />Heures de sommeil</span>
        <span className="flex items-center gap-1.5"><span className="h-[2px] w-4" style={{ backgroundColor: 'var(--text-primary)' }} />Coucher moyen</span>
        <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: 'var(--text-primary)' }} />Lever moyen</span>
      </div>
    </div>
  );
}
