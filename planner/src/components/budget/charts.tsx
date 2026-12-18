// Graphiques du budget, dessinés en SVG : jauge en arc, anneau, courbe.
import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { euro } from '@/budget/format';

const GREEN = '#30D158', ORANGE = '#FF9F0A', RED = '#FF453A';

/** Jauge en arc (270°) : part utilisée, pastille % au bout ; rouge au-delà de 100 % */
export function ArcGauge({ ratio, center, sub, left, right, onClick, neutral }: {
  ratio: number; center: string; sub?: string; left: [string, string]; right: [string, string]; onClick?: () => void;
  /** Jauge informative (fixes) : couleur du texte (blanc en sombre, noir en clair), jamais d'alerte */
  neutral?: boolean;
}) {
  const over = !neutral && ratio > 1;
  const color = neutral ? 'var(--text-primary)' : over ? RED : ratio >= 0.8 ? ORANGE : GREEN;
  const R = 92, C = 2 * Math.PI * R, arc = C * 0.75;
  const shown = Math.min(Math.max(ratio, 0), 1);
  const a = (135 + 270 * shown) * (Math.PI / 180);
  const px = 120 + R * Math.cos(a), py = 120 + R * Math.sin(a);
  const pct = `${Math.round(ratio * 100)}%`;
  // Au bout de l'arc (≥ 85 %), la pastille tomberait sur le montant de droite : le % passe sous le montant central
  const pill = shown < 0.85;
  return (
    <button type="button" onClick={onClick} className="block w-full" aria-label={center}>
      <svg viewBox="-16 0 272 228" className="mx-auto block w-full max-w-[320px]">
        <circle cx="120" cy="120" r={R} fill="none" stroke={color} strokeOpacity="0.2" strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${arc} ${C}`} transform="rotate(135 120 120)" />
        <motion.circle cx="120" cy="120" r={R} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round"
          initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${arc * shown} ${C}` }} transition={{ duration: 0.6, ease: 'easeOut' }}
          transform="rotate(135 120 120)" />
        {pill && (
          <g>
            <circle cx={px} cy={py} r="17" fill="var(--bg-card)" stroke="var(--border-subtle)" />
            <text x={px} y={py + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill={color}>{pct}</text>
          </g>
        )}
        <text x="120" y="118" textAnchor="middle" fontSize="30" fontWeight="700" fill={over ? RED : color}>{center}</text>
        {(sub || !pill) && <text x="120" y="142" textAnchor="middle" fontSize="13" fill="var(--text-secondary)">{[sub, pill ? null : pct].filter(Boolean).join(' · ')}</text>}
        {/* Libellés calés sur les bords (centrés, « Dépensé aujourd'hui » sortait du cadre) */}
        <text x="-12" y="208" textAnchor="start" fontSize="15" fontWeight="700" fill="var(--text-primary)">{left[0]}</text>
        <text x="-12" y="223" textAnchor="start" fontSize="11" fill="var(--text-secondary)">{left[1]}</text>
        <text x="252" y="208" textAnchor="end" fontSize="15" fontWeight="700" fill="var(--text-primary)">{right[0]}</text>
        <text x="252" y="223" textAnchor="end" fontSize="11" fill="var(--text-secondary)">{right[1]}</text>
      </svg>
    </button>
  );
}

export interface Slice { id: string; value: number; color: string; label: string }

/**
 * Anneau : une couleur par part ; toucher une couleur ou son étiquette = ouvrir son détail.
 * Chaque part a son étiquette (valeur + nom) reliée par un trait coudé. Les étiquettes sont rangées en
 * deux colonnes (gauche / droite) et espacées d'au moins une hauteur d'étiquette : jamais de chevauchement ;
 * le cadre s'agrandit en hauteur si besoin.
 */
export function Donut({ slices, size = 180, thickness = 30, onPick, labels = true, mode = 'pct', center }: {
  slices: Slice[]; size?: number; thickness?: number; onPick?: (id: string) => void; labels?: boolean; mode?: 'pct' | 'eur'; center?: React.ReactNode;
}) {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const R = size / 2 - thickness / 2, c = size / 2;
  let acc = 0;
  const parts = total > 0 ? slices.filter(x => x.value > 0).map(x => {
    const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2; acc += x.value;
    const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    return { ...x, a0, a1, share: x.value / total };
  }) : [];
  const arcPath = (a0: number, a1: number) => {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${c + R * Math.cos(a0)} ${c + R * Math.sin(a0)} A ${R} ${R} 0 ${large} 1 ${c + R * Math.cos(a1)} ${c + R * Math.sin(a1)}`;
  };
  // Étiquettes : position voulue = au niveau du milieu de la part, puis écartées dans chaque colonne
  const GAP = 31, outer = R + thickness / 2;
  // Côté de chaque étiquette : celui de sa part, puis on équilibre les deux colonnes en basculant les parts
  // proches du haut ou du bas de l'anneau (|cos| petit) : le trait reste court et ne croise pas l'anneau
  const sideOf = new Map(parts.map(p => [p.id, Math.cos((p.a0 + p.a1) / 2) >= 0 ? 'r' : 'l'] as [string, 'l' | 'r']));
  for (let guard = 0; guard < parts.length; guard++) {
    const nr = [...sideOf.values()].filter(x => x === 'r').length, nl = parts.length - nr;
    if (Math.abs(nr - nl) <= 1) break;
    const from = nr > nl ? 'r' : 'l';
    const cand = parts.filter(p => sideOf.get(p.id) === from && Math.abs(Math.cos((p.a0 + p.a1) / 2)) < 0.6)
      .sort((a, b) => Math.abs(Math.cos((a.a0 + a.a1) / 2)) - Math.abs(Math.cos((b.a0 + b.a1) / 2)))[0];
    if (!cand) break;
    sideOf.set(cand.id, from === 'r' ? 'l' : 'r');
  }
  const placed = labels ? (['l', 'r'] as const).flatMap(side => {
    const col = parts.map(p => ({ p, m: (p.a0 + p.a1) / 2 })).filter(o => sideOf.get(o.p.id) === side)
      .map(o => ({ ...o, side, want: c + (outer + 10) * Math.sin(o.m) - 6 })).sort((a, b) => a.want - b.want);
    // Groupes d'étiquettes qui se gêneraient : centrés sur la moyenne de leurs positions voulues (on écarte
    // vers le haut ET vers le bas, donc les traits ne repassent pas sur l'anneau)
    const groups: { idx: number[]; top: number }[] = [];
    col.forEach((o, i) => {
      groups.push({ idx: [i], top: o.want });
      while (groups.length > 1) {
        const b = groups[groups.length - 1], a = groups[groups.length - 2];
        if (a.top + a.idx.length * GAP <= b.top) break;
        const idx = [...a.idx, ...b.idx];
        const mean = idx.reduce((t, k) => t + col[k].want, 0) / idx.length;
        groups.splice(-2, 2, { idx, top: mean - ((idx.length - 1) * GAP) / 2 });
      }
    });
    const ys: number[] = [];
    for (const g of groups) g.idx.forEach((k, n) => { ys[k] = g.top + n * GAP; });
    return col.map((o, i) => ({ ...o, y: ys[i] }));
  }) : [];
  const minY = Math.min(-8, ...placed.map(o => o.y - 12));
  const maxY = Math.max(size + 8, ...placed.map(o => o.y + 18));
  const pad = labels ? 108 : 0;
  const colX = (side: 'l' | 'r') => (side === 'r' ? c + outer + 18 : c - outer - 18);
  const short = (t: string) => (t.length > 13 ? `${t.slice(0, 12)}…` : t);
  return (
    <svg viewBox={`${-pad} ${minY} ${size + pad * 2} ${maxY - minY}`} className="mx-auto block w-full" style={{ maxWidth: size + pad * 2 }}>
      {parts.length === 0 && <circle cx={c} cy={c} r={R} fill="none" stroke="var(--bg-secondary)" strokeWidth={thickness} />}
      {parts.map(p => (
        <path key={p.id} d={arcPath(p.a0, p.a1)} fill="none" stroke={p.color} strokeWidth={thickness}
          style={{ cursor: onPick ? 'pointer' : undefined }} onClick={() => onPick?.(p.id)} />
      ))}
      {parts.length > 1 && parts.map(p => (
        <line key={`s${p.id}`} x1={c + (R - thickness / 2) * Math.cos(p.a0)} y1={c + (R - thickness / 2) * Math.sin(p.a0)}
          x2={c + (R + thickness / 2) * Math.cos(p.a0)} y2={c + (R + thickness / 2) * Math.sin(p.a0)} stroke="var(--bg-card)" strokeWidth="2" />
      ))}
      {placed.map(o => {
        const { p, m, side, y } = o;
        const right = side === 'r';
        const x0 = c + (outer + 1) * Math.cos(m), y0 = c + (outer + 1) * Math.sin(m);
        const tx = colX(side);
        const ly = y + 7; // hauteur du trait : entre les deux lignes de texte
        // Coude : à la hauteur de l'étiquette, juste à l'extérieur de l'anneau (jamais par-dessus)
        const dy = Math.min(Math.abs(ly - c), outer + 6);
        const x1 = c + (right ? 1 : -1) * Math.max(Math.sqrt(Math.max((outer + 6) ** 2 - dy * dy, 0)), Math.abs(x0 - c) + 2);
        return (
          <g key={`l${p.id}`} onClick={() => onPick?.(p.id)} style={{ cursor: onPick ? 'pointer' : undefined }}>
            <polyline points={`${x0},${y0} ${x1},${ly} ${tx + (right ? -3 : 3)},${ly}`} fill="none" stroke={p.color} strokeWidth="1" strokeOpacity="0.9" />
            <text x={tx} y={y + 3} textAnchor={right ? 'start' : 'end'} fontSize="13" fontWeight="700" fill="var(--text-primary)">
              {mode === 'pct' ? `${(p.share >= 0.1 ? Math.round(p.share * 100) : Math.round(p.share * 1000) / 10).toLocaleString('fr-FR')} %` : euro(p.value)}
            </text>
            <text x={tx} y={y + 18} textAnchor={right ? 'start' : 'end'} fontSize="12" fill="var(--text-secondary)">{short(p.label)}</text>
          </g>
        );
      })}
      {center && <foreignObject x={c - R + thickness / 2} y={c - 30} width={(R - thickness / 2) * 2} height="60">{center}</foreignObject>}
    </svg>
  );
}

/**
 * Mini-jauge en demi-cercle d'une catégorie. L'arc représente tout ce qui est prévu (budget variable + fixes) :
 * la part du variable en trait plein (remplie selon le variable dépensé), la part des fixes en pointillés
 * (remplie au fil des fixes passées). Sans rien de prévu : arc gris.
 */
export function SemiGauge({ budget, variable, fixedPlanned, fixedSpent, color, children }: {
  budget: number; variable: number; fixedPlanned: number; fixedSpent: number; color: string; children?: React.ReactNode;
}) {
  const target = budget + fixedPlanned;
  const r = 40, cx = 50, cy = 50, sw = 9;
  const pt = (f: number) => { const a = Math.PI + f * Math.PI; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const arc = (f0: number, f1: number) => {
    if (f1 - f0 <= 0.0005) return '';
    const [x0, y0] = pt(f0), [x1, y1] = pt(f1);
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  };
  const fv = target > 0 ? budget / target : 0;
  const ratio = budget > 0 ? variable / budget : 0;
  // Couleurs : l'arc garde toujours la couleur de la catégorie (jamais d'orange/rouge d'alerte mélangé) ;
  // le fond est neutre ; l'état (80 %, dépassé) se lit dans le texte de la tuile.
  const track = 'var(--text-secondary)';
  const vFill = budget > 0 ? Math.min(ratio, 1) * fv : 0;
  const gap = fv > 0 && fv < 1 ? 0.012 : 0;
  const fFill = fixedPlanned > 0 ? Math.min(fixedSpent / fixedPlanned, 1) * (1 - fv - gap) : 0;
  return (
    <svg viewBox="0 0 100 60" className="block w-full" aria-hidden>
      {target <= 0 ? (
        <path d={arc(0, 1)} fill="none" stroke={track} strokeOpacity="0.18" strokeWidth={sw} />
      ) : (
        <>
          {fv > 0 && <path d={arc(0, fv)} fill="none" stroke={track} strokeOpacity="0.18" strokeWidth={sw} />}
          {fv < 1 && <path d={arc(fv + gap, 1)} fill="none" stroke={track} strokeOpacity="0.25" strokeWidth={sw} strokeDasharray="2.5 2.5" />}
          {vFill > 0 && <path d={arc(0, vFill)} fill="none" stroke={color} strokeWidth={sw} />}
          {fFill > 0 && <path d={arc(fv + gap, fv + gap + fFill)} fill="none" stroke={color} strokeWidth={sw} strokeDasharray="2.5 2.5" />}
        </>
      )}
      {children}
    </svg>
  );
}

export interface LinePoint { label: string; value: number; projected?: boolean; key: string }

/** Courbe : trait plein pour le réel, pointillés pour la prévision ; toucher un point = bulle avec la valeur */
/**
 * Courbe : toucher ou glisser le doigt affiche la valeur du point le plus proche (bulle) ; toucher à nouveau
 * le point choisi l'ouvre (onPick), sauf s'il vaut 0. `markKey` : repère vertical (« auj. »), toujours étiqueté.
 * `forceLabels` : étiquettes à toujours afficher (ex. changement de mois).
 */
export function LineChart({ points, color, height = 170, fill = true, onPick, money = true, markKey, forceLabels }: {
  points: LinePoint[]; color: string; height?: number; fill?: boolean; onPick?: (p: LinePoint) => void; money?: boolean; markKey?: string; forceLabels?: string[];
}) {
  const [sel, setSel] = useState<number | null>(null);
  const drag = useRef<{ start: number | null; moved: boolean } | null>(null);
  if (!points.length) return null;
  const W = 340, H = height, L = 40, B = 22, T = 30;
  const vals = points.map(p => p.value);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  if (hi - lo < 1) hi = lo + 1;
  const step = niceStep((hi - lo) / 4);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const x = (i: number) => L + (points.length === 1 ? (W - L) / 2 : (i * (W - L - 8)) / (points.length - 1));
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const real = points.map((p, i) => ({ p, i })).filter(o => !o.p.projected);
  const proj = points.map((p, i) => ({ p, i })).filter(o => o.p.projected);
  const path = (arr: { p: LinePoint; i: number }[]) => arr.map((o, k) => `${k ? 'L' : 'M'} ${x(o.i)} ${y(o.p.value)}`).join(' ');
  const lastReal = real[real.length - 1];
  const projPath = lastReal && proj.length ? path([lastReal, ...proj]) : path(proj);
  const ticks: number[] = []; for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
  const every = Math.max(1, Math.ceil(points.length / 6));
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v)));
  const s = sel != null ? points[sel] : null;
  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0; for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    return best;
  };
  const bubble = s ? `${s.label ? `${/^\d+$/.test(s.label) ? `Le ${Number(s.label)}` : s.label} · ` : ''}${money ? euro(s.value) : s.value}${s.projected ? ' · prévu' : ''}` : '';
  const bw = Math.min(W, 14 + bubble.length * 6.6);
  const markIndex = markKey ? points.findIndex(p => p.key === markKey) : -1;
  // Étiquettes : une sur `every`, la dernière, et celles imposées (repère, changements de mois), sans chevauchement
  const forced = new Set(points.map((p, i) => (i === markIndex || forceLabels?.includes(p.key) ? i : -1)).filter(i => i >= 0));
  const labelIdx: number[] = [];
  for (const i of [...forced].sort((a, b) => a - b)) labelIdx.push(i);
  points.forEach((_, i) => {
    if (forced.has(i) || !(i % every === 0 || i === points.length - 1)) return;
    if (labelIdx.every(j => Math.abs(x(j) - x(i)) > 30)) labelIdx.push(i);
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full select-none" data-own-swipe style={{ touchAction: 'pan-y' }}
      onPointerDown={e => { const i = nearest(e); drag.current = { start: sel, moved: false }; setSel(i); }}
      onPointerMove={e => { if (!drag.current) return; const i = nearest(e); if (i !== sel) { drag.current.moved = true; setSel(i); } }}
      onPointerUp={e => {
        const d = drag.current; drag.current = null;
        const i = nearest(e);
        // Second toucher sur le même point, sans glisser : ouvrir (rien à ouvrir pour un point à 0)
        if (d && !d.moved && d.start === i && onPick && points[i].value !== 0) onPick(points[i]);
      }}
      onPointerCancel={() => { drag.current = null; }}>
      {ticks.map(v => (
        <g key={v}>
          <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--text-secondary)' : color} strokeOpacity={v === 0 ? 0.35 : 0.25} strokeDasharray={v === 0 ? undefined : '4 4'} />
          <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--text-secondary)">{fmt(v)}</text>
        </g>
      ))}
      {fill && real.length > 1 && (
        <path d={`${path(real)} L ${x(lastReal.i)} ${y(Math.max(lo, 0))} L ${x(real[0].i)} ${y(Math.max(lo, 0))} Z`} fill={color} fillOpacity="0.16" />
      )}
      {real.length > 1 && <path d={path(real)} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />}
      {proj.length > 0 && <path d={projPath} fill="none" stroke={color} strokeWidth="2.2" strokeDasharray="5 5" strokeOpacity="0.8" />}
      {points.map((p, i) => (
        <circle key={p.key} cx={x(i)} cy={y(p.value)} r={sel === i ? 5 : points.length > 20 ? 2.5 : 3.5}
          fill={p.projected ? 'var(--bg-card)' : color} stroke={color} strokeWidth={p.projected ? 1.5 : 0} />
      ))}
      {markIndex >= 0 && <line x1={x(markIndex)} x2={x(markIndex)} y1={T - 6} y2={H - B} stroke="var(--text-secondary)" strokeOpacity="0.5" strokeDasharray="2 3" />}
      {labelIdx.map(i => { const p = points[i]; const last = i === points.length - 1 && points.length > 1; return (
        <text key={`t${p.key}`} x={last ? W : x(i)} y={H - 6} textAnchor={last ? 'end' : 'middle'} fontSize="10" fontWeight={i === markIndex ? 700 : 400} fill={i === markIndex ? 'var(--text-primary)' : 'var(--text-secondary)'}>{p.label}</text>
      ); })}
      {s && sel != null && (
        <g>
          <line x1={x(sel)} x2={x(sel)} y1={y(s.value)} y2={H - B} stroke={color} strokeDasharray="3 3" />
          <rect x={Math.min(W - bw, Math.max(0, x(sel) - bw / 2))} y={Math.max(0, y(s.value) - 30)} width={bw} height="22" rx="7" fill={color} />
          <text x={Math.min(W - bw / 2, Math.max(bw / 2, x(sel)))} y={Math.max(0, y(s.value) - 30) + 15} textAnchor="middle" fontSize="12" fontWeight="700" fill="#111">{bubble}</text>
        </g>
      )}
    </svg>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Bascule à deux options (% / €, Dépenses / Recettes…) */
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full p-0.5" style={{ backgroundColor: 'var(--bg-secondary)' }}>
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} className="rounded-full px-3 py-1 text-[13px] font-semibold"
          style={{ backgroundColor: value === v ? 'var(--bg-card)' : 'transparent', color: value === v ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{l}</button>
      ))}
    </div>
  );
}
