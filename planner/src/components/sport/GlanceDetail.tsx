// Fiche d'une tuile « coup d'œil » : historique par jour, semaine ou mois (graphe tactile),
// repères, et le détail de la période touchée (mesures Garmin du jour, ou séances).
import { useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Moon, Sun } from 'lucide-react';
import { bedMinutes, fmtBed, groupColor, hm, hmShort, periodOf, tileById, type GlanceCtx, type GlanceTile, type SleepMetric } from '@/sport/glance';
import { type HealthDay, type HevyWorkout } from '@/sport/hevy';
import {
  bucketWorkouts, healthDays, makeBuckets, seriesValues, SPAN_LABEL, summarize, type Bucket, type Series, type Span,
} from '@/sport/series';
import { BottomSheet } from './BottomSheet';
import { ActivityLine } from './ActivityLine';
import { TouchChart, type ChartPoint } from './TouchChart';
import { SleepScheduleChart, type SchedulePoint } from './SleepScheduleChart';

const RANGE: Record<Span, string> = { day: '14 derniers jours', week: '12 dernières semaines', month: '12 derniers mois' };
const PER: Record<Span, string> = { day: 'par jour', week: 'par semaine', month: 'par mois' };

function Segmented({ spans, value, onChange }: { spans: Span[]; value: Span; onChange: (s: Span) => void }) {
  if (spans.length < 2) return null;
  return (
    <div className="flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
      {spans.map(s => (
        <button key={s} type="button" onClick={() => onChange(s)} className="flex-1 rounded-lg py-2 text-sm font-semibold transition-colors"
          style={{ backgroundColor: value === s ? 'var(--bg-card)' : 'transparent', color: value === s ? 'var(--text-primary)' : 'var(--text-secondary)',
            boxShadow: value === s ? '0 1px 4px rgba(0,0,0,0.25)' : undefined }}>
          {SPAN_LABEL[s]}
        </button>
      ))}
    </div>
  );
}

function Header({ t, ctx }: { t: GlanceTile; ctx: GlanceCtx }) {
  const color = groupColor(t.group);
  return (
    <div className="flex items-center gap-3 px-5 pb-3">
      <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: `${color}26` }}>
        <t.Icon size={22} color={color} strokeWidth={2.3} />
      </div>
      <div className="min-w-0">
        <h2 className="truncate text-[22px] font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>{t.label}</h2>
        <p className="truncate text-sm" style={{ color: 'var(--text-secondary)' }}>
          {t.value(ctx)} · {periodOf(t, ctx)}
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="min-w-0 rounded-2xl px-3 py-2.5" style={{ backgroundColor: 'var(--bg-secondary)' }}>
      <p className="truncate text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>{label}</p>
      <p className="mt-0.5 truncate text-[17px] font-bold tabular-nums" style={{ color: color ?? 'var(--text-primary)' }}>{value}</p>
      {sub && <p className="truncate text-[10px] first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>{sub}</p>}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Historique d'une tuile ordinaire */
function SeriesDetail({ t, s, ctx, onOpenWorkout }: { t: GlanceTile; s: Series; ctx: GlanceCtx; onOpenWorkout?: (w: HevyWorkout) => void }) {
  const spans = s.spans ?? ['day', 'week', 'month'];
  const [span, setSpan] = useState<Span>(spans.includes('week') ? 'week' : spans[0]);
  const color = groupColor(t.group);
  const buckets = useMemo(() => makeBuckets(span, ctx.today), [span, ctx.today]);
  const values = useMemo(() => seriesValues(s, ctx, buckets, ctx.today), [s, ctx, buckets]);
  const last = values.map(v => v !== null).lastIndexOf(true);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [span]);
  const selected = picked ?? (last >= 0 ? last : buckets.length - 1);
  const sum = summarize(values, s);
  const data: ChartPoint[] = buckets.map((b, i) => ({ key: b.key, axis: b.axis, title: b.title, value: values[i] }));
  const b = buckets[selected];

  return (
    <div className="space-y-4 px-5 pb-10">
      <Segmented spans={spans} value={span} onChange={setSpan} />

      <div className="rounded-3xl p-4" style={{ background: `linear-gradient(180deg, ${color}1F 0%, var(--bg-secondary) 70%)` }}>
        <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          {s.summary === 'total' ? `Total · ${RANGE[span]}` : `Moyenne ${PER[span]} · ${RANGE[span]}`}
        </p>
        <p className="mt-0.5 text-[34px] font-bold leading-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
          {sum ? s.fmt(s.summary === 'total' ? sum.total : sum.avg) : '—'}
        </p>
        {sum && s.summary === 'total' && (
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>soit {s.fmt(sum.avg)} {PER[span]} en moyenne</p>
        )}
        <div className="mt-4">
          <TouchChart data={data} color={color} fmt={s.fmt} selected={selected} onSelect={setPicked}
            avg={sum && sum.active > 1 ? sum.avg : null} time={s.time} />
        </div>
      </div>

      {sum && (
        <div className="grid grid-cols-2 gap-2">
          {sum.best >= 0 && <Stat label={s.lowerIsBetter ? 'Meilleur (le plus bas)' : 'Le plus haut'} value={s.fmt(values[sum.best]!)} sub={buckets[sum.best].title} color={color} />}
          {sum.low >= 0 && sum.low !== sum.best && <Stat label={s.lowerIsBetter ? 'Le plus haut' : 'Le plus bas'} value={s.fmt(values[sum.low]!)} sub={buckets[sum.low].title} />}
        </div>
      )}

      {b && s.kind === 'health' && s.related && <RelatedBlock s={s} days={healthDays(ctx, b)} title={b.title} span={span} />}
      {b && s.kind === 'workouts' && <WorkoutsBlock list={bucketWorkouts({ ...s, units: false }, ctx, b)} title={b.title} onOpen={onOpenWorkout} />}
    </div>
  );
}

function RelatedBlock({ s, days, title, span }: { s: Series & { kind: 'health' }; days: HealthDay[]; title: string; span: Span }) {
  const rows = s.related!.map(f => {
    const v = days.map(f.get).filter((x): x is number => typeof x === 'number' && x > 0);
    return { label: f.label, value: v.length ? f.fmt(v.reduce((a, c) => a + c, 0) / v.length) : '—' };
  });
  return (
    <div>
      <h3 className="px-1 pb-2 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>
        {cap(title)}{span !== 'day' ? ' · moyennes par jour' : ''}
      </h3>
      <div className="grid grid-cols-2 gap-2">{rows.map(r => <Stat key={r.label} label={r.label} value={r.value} />)}</div>
    </div>
  );
}

function WorkoutsBlock({ list, title, onOpen }: { list: HevyWorkout[]; title: string; onOpen?: (w: HevyWorkout) => void }) {
  const sorted = [...list].sort((a, b) => b.start_time.localeCompare(a.start_time));
  return (
    <div>
      <h3 className="px-1 pb-2 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>{cap(title)}</h3>
      {sorted.length ? (
        <div className="space-y-2">{sorted.slice(0, 20).map(w => <ActivityLine key={w.id} w={w} onToggle={onOpen ? () => onOpen(w) : undefined} />)}</div>
      ) : (
        <p className="rounded-2xl px-4 py-3 text-sm" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>Aucune séance sur cette période.</p>
      )}
    </div>
  );
}

// ---------------- Sommeil ----------------
export const PHASES = [
  { id: 'deep', label: 'Profond', color: '#3D5AFE', get: (h: HealthDay) => h.deepSec, level: 0 },
  { id: 'light', label: 'Léger', color: '#64B5F6', get: (h: HealthDay) => h.lightSec, level: 1 },
  { id: 'rem', label: 'Paradoxal', color: '#C77DFF', get: (h: HealthDay) => h.remSec, level: 2 },
  { id: 'awake', label: 'Éveil', color: '#FF8FB8', get: (h: HealthDay) => h.awakeSec, level: 3 },
] as const;

const SLEEP_METRICS: { id: SleepMetric | 'deep' | 'rem'; label: string }[] = [
  { id: 'duration', label: 'Durée' }, { id: 'score', label: 'Score' }, { id: 'deep', label: 'Profond' },
  { id: 'rem', label: 'Paradoxal' }, { id: 'bedtime', label: 'Horaires' },
];
type SM = typeof SLEEP_METRICS[number]['id'];

const scoreLabel = (v: number) => (v >= 90 ? 'Excellent' : v >= 80 ? 'Bon' : v >= 60 ? 'Passable' : 'Médiocre');
const scoreColor = (v: number) => (v >= 80 ? '#30D158' : v >= 60 ? '#0A84FF' : '#FF9F0A');
const hhmm = (ms: number) => format(new Date(ms), 'HH:mm');

function ScoreRing({ score }: { score: number }) {
  const r = 30, c = 2 * Math.PI * r, col = scoreColor(score);
  return (
    <div className="relative h-[76px] w-[76px] flex-shrink-0">
      <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
        <circle cx={38} cy={38} r={r} fill="none" stroke="var(--text-secondary)" strokeOpacity={0.15} strokeWidth={7} />
        <circle cx={38} cy={38} r={r} fill="none" stroke={col} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${(c * score) / 100} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[22px] font-bold leading-none tabular-nums" style={{ color: 'var(--text-primary)' }}>{Math.round(score)}</span>
        <span className="mt-0.5 text-[9px] font-semibold" style={{ color: col }}>{scoreLabel(score)}</span>
      </div>
    </div>
  );
}

/** Hypnogramme : une ligne par phase, la nuit de gauche à droite */
function Hypnogram({ stages }: { stages: [number, number, number][] }) {
  const start = stages[0][0], end = stages[stages.length - 1][1];
  const W = 100, lane = 22, gap = 4, H = 4 * lane;
  // Profond en bas, éveil en haut (comme Garmin Connect)
  const laneY = (lv: number) => (3 - lv) * lane;
  const x = (t: number) => ((t - start) / (end - start || 1)) * W;
  const hours: number[] = [];
  const first = new Date(start); first.setMinutes(0, 0, 0);
  for (let t = first.getTime() + 3600_000; t < end; t += 3600_000) hours.push(t);
  const showEvery = hours.length > 6 ? 2 : 1;
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex w-[54px] flex-shrink-0 flex-col justify-between py-[3px] text-[10px]" style={{ height: H, color: 'var(--text-secondary)' }}>
          {[...PHASES].reverse().map(p => <span key={p.id} className="leading-none" style={{ color: p.color }}>{p.label}</span>)}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="flex-1" style={{ height: H }}>
          {[0, 1, 2, 3].map(lv => <rect key={lv} x={0} y={laneY(lv) + gap / 2} width={W} height={lane - gap} fill="var(--text-secondary)" fillOpacity={0.06} />)}
          {stages.map(([a, b, lv], i) => {
            const p = PHASES[lv];
            const next = stages[i + 1];
            return (
              <g key={i}>
                <rect x={x(a)} y={laneY(lv) + gap / 2} width={Math.max(0.3, x(b) - x(a))} height={lane - gap} fill={p.color} />
                {next && <line x1={x(b)} x2={x(b)} y1={laneY(lv) + lane / 2} y2={laneY(next[2]) + lane / 2}
                  stroke="var(--text-secondary)" strokeOpacity={0.35} strokeWidth={0.25} vectorEffect="non-scaling-stroke" />}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="relative ml-[62px] mt-1 h-3 text-[10px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
        <span className="absolute left-0">{hhmm(start)}</span>
        {hours.filter((_, i) => i % showEvery === showEvery - 1).map(t => {
          const pct = ((t - start) / (end - start)) * 100;
          return pct > 20 && pct < 80 ? <span key={t} className="absolute -translate-x-1/2" style={{ left: `${pct}%` }}>{format(new Date(t), 'H')}h</span> : null;
        })}
        <span className="absolute right-0">{hhmm(end)}</span>
      </div>
    </div>
  );
}

function NightCard({ date, h }: { date: string; h: HealthDay | undefined }) {
  const prev = addDays(parseISO(date), -1);
  const title = `Nuit du ${format(prev, 'EEE d', { locale: fr })} au ${format(parseISO(date), 'EEE d MMM', { locale: fr })}`.replace(/\./g, '');
  const total = h ? PHASES.reduce((a, p) => a + (p.get(h) ?? 0), 0) : 0;
  return (
    <div className="rounded-3xl p-4" style={{ background: 'linear-gradient(180deg, #BF5AF226 0%, var(--bg-secondary) 75%)' }}>
      <p className="text-xs font-semibold first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>{title}</p>
      {!h?.sleepSec ? (
        <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>Pas de données de sommeil pour cette nuit.</p>
      ) : (
        <>
          <div className="mt-1 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[34px] font-bold leading-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>{hm(h.sleepSec)}</p>
              {h.sleepStart && h.sleepEnd && (
                <p className="mt-0.5 flex items-center gap-1.5 text-sm tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  <Moon size={13} color="#BF5AF2" /> {hhmm(h.sleepStart)}
                  <span className="opacity-50">→</span>
                  <Sun size={13} color="#FFD60A" /> {hhmm(h.sleepEnd)}
                </p>
              )}
            </div>
            {h.sleepScore ? <ScoreRing score={h.sleepScore} /> : null}
          </div>

          {h.stages && h.stages.length > 1 && <div className="mt-4"><Hypnogram stages={h.stages} /></div>}

          {total > 0 && (
            <div className="mt-4">
              <div className="flex h-2.5 overflow-hidden rounded-full">
                {PHASES.map(p => { const v = p.get(h) ?? 0; return v ? <div key={p.id} style={{ width: `${(v / total) * 100}%`, backgroundColor: p.color }} /> : null; })}
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {PHASES.map(p => {
                  const v = p.get(h) ?? 0;
                  return (
                    <div key={p.id} className="min-w-0">
                      <p className="flex items-center gap-1 text-[11px] font-semibold" style={{ color: p.color }}>
                        <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: p.color }} />{p.label}
                      </p>
                      <p className="mt-0.5 text-[15px] font-bold leading-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>{v ? hmShort(v) : '—'}</p>
                      <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>{v ? `${Math.round((v / total) * 100)} %` : ''}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ['FC au repos', h.restingHr && `${Math.round(h.restingHr)} bpm`],
              ['VFC', h.hrv && `${Math.round(h.hrv)} ms`],
              ['Respiration', h.respiration && `${(Math.round(h.respiration * 10) / 10).toLocaleString('fr-FR')} /min`],
              ['SpO2', h.spo2 && `${Math.round(h.spo2)} %`],
              ['Stress', h.sleepStress && String(Math.round(h.sleepStress))],
              ['Réveils', h.awakeCount !== undefined ? String(h.awakeCount) : undefined],
            ].filter(([, v]) => v).map(([l, v]) => (
              <div key={l as string} className="rounded-xl px-2.5 py-2" style={{ backgroundColor: 'var(--bg-card)' }}>
                <p className="truncate text-[10px] font-semibold" style={{ color: 'var(--text-secondary)' }}>{l}</p>
                <p className="truncate text-[14px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{v}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SleepDetail({ ctx, metric: initial }: { ctx: GlanceCtx; metric: SleepMetric }) {
  const PURPLE = '#BF5AF2';
  const [metric, setMetric] = useState<SM>(initial);
  const [span, setSpan] = useState<Span>('day');
  const buckets = useMemo(() => makeBuckets(span, ctx.today), [span, ctx.today]);
  const lastNight = Object.keys(ctx.health).sort().reverse().find(d => d <= ctx.today && ctx.health[d].sleepSec) ?? ctx.today;
  const [night, setNight] = useState(lastNight);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [span, metric]);

  const get = (h: HealthDay): number | undefined => {
    if (metric === 'duration') return h.sleepSec;
    if (metric === 'score') return h.sleepScore;
    if (metric === 'deep') return h.deepSec;
    if (metric === 'rem') return h.remSec;
    return h.sleepStart && h.sleepEnd ? bedMinutes(h.sleepStart) + 1 : undefined; // +1 : 18:00 pile compte quand même
  };
  const avgDays = (days: HealthDay[]) => {
    const v = days.map(get).filter((x): x is number => typeof x === 'number' && x > 0);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const values = buckets.map(b => (b.from > ctx.today ? null : avgDays(healthDays(ctx, b))));
  const fmt = (v: number) => (metric === 'score' ? String(Math.round(v)) : metric === 'bedtime' ? fmtBed(v - 1) : hmShort(v));
  const data: ChartPoint[] = buckets.map((b, i) => {
    const h = ctx.health[b.from];
    const stack = span === 'day' && metric === 'duration' && h?.deepSec
      ? PHASES.filter(p => p.id !== 'awake').map(p => ({ value: p.get(h) ?? 0, color: p.color })) : undefined;
    return { key: b.key, axis: b.axis, title: b.title, value: values[i], stack };
  });
  const lastIdx = values.map(v => v !== null).lastIndexOf(true);
  const nightIdx = span === 'day' ? buckets.findIndex(b => b.from === night) : -1;
  const selected = picked ?? (nightIdx >= 0 && values[nightIdx] !== null ? nightIdx : lastIdx >= 0 ? lastIdx : buckets.length - 1);
  const select = (i: number) => { setPicked(i); if (span === 'day') setNight(buckets[i].from); };
  const vals = values.filter((v): v is number => v !== null);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;

  // Horaires (comme la « régularité du sommeil » de Garmin) : coucher et lever moyens par nuit / semaine / mois
  const avgOfDays = (days: HealthDay[], f: (h: HealthDay) => number | undefined) => {
    const v = days.map(f).filter((x): x is number => typeof x === 'number');
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const schedule: SchedulePoint[] = buckets.map(b => {
    const days = b.from > ctx.today ? [] : healthDays(ctx, b).filter(h => h.sleepStart && h.sleepEnd);
    return { key: b.key, axis: b.axis, title: b.title,
      bed: avgOfDays(days, h => bedMinutes(h.sleepStart!)), wake: avgOfDays(days, h => bedMinutes(h.sleepEnd!)) };
  });
  const withTimes = buckets.flatMap(b => (b.from > ctx.today ? [] : healthDays(ctx, b))).filter(h => h.sleepStart && h.sleepEnd);
  const avgBed = avgOfDays(withTimes, h => bedMinutes(h.sleepStart!));
  const avgWake = avgOfDays(withTimes, h => bedMinutes(h.sleepEnd!));
  // Régularité : de combien l'heure de coucher varie d'une nuit à l'autre (écart type, en minutes)
  const bedSpread = (() => {
    const v = withTimes.map(h => bedMinutes(h.sleepStart!));
    if (v.length < 3 || avgBed === null) return null;
    return Math.round(Math.sqrt(v.reduce((a, x) => a + (x - avgBed) ** 2, 0) / v.length));
  })();

  // Moyennes des phases sur la période affichée
  const periodDays = buckets.flatMap((b: Bucket) => healthDays(ctx, b)).filter(h => h.deepSec);

  return (
    <div className="space-y-4 px-5 pb-10">
      <NightCard date={night} h={ctx.health[night]} />

      <div>
        <h3 className="px-1 pb-2 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>Historique</h3>
        <Segmented spans={['day', 'week', 'month']} value={span} onChange={setSpan} />
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1 scroll-touch">
          {SLEEP_METRICS.map(m => (
            <button key={m.id} type="button" onClick={() => setMetric(m.id)} className="flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold"
              style={{ backgroundColor: metric === m.id ? PURPLE : 'var(--bg-secondary)', color: metric === m.id ? '#FFFFFF' : 'var(--text-primary)' }}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="mt-3 rounded-3xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          {metric === 'bedtime' ? (
            <>
              <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                {span === 'day' ? 'Par nuit' : `Moyenne par nuit, ${span === 'week' ? 'par semaine' : 'par mois'}`} · {RANGE[span]}
              </p>
              <div className="mt-1 grid grid-cols-3 gap-3">
                <div>
                  <p className="text-[26px] font-bold leading-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>{avgBed !== null ? fmtBed(avgBed) : '—'}</p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Coucher moyen</p>
                </div>
                <div>
                  <p className="text-[26px] font-bold leading-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>{avgWake !== null ? fmtBed(avgWake) : '—'}</p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Lever moyen</p>
                </div>
                <div>
                  <p className="text-[26px] font-bold leading-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>{bedSpread !== null ? `±${bedSpread}` : '—'}<span className="text-sm font-semibold"> min</span></p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Régularité du coucher</p>
                </div>
              </div>
              {withTimes.length === 0 && (
                <p className="mt-2 text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  Les heures de coucher et de lever arrivent de Garmin au fil des actualisations (10 nuits à chaque fois).
                </p>
              )}
              <div className="mt-4">
                <SleepScheduleChart data={schedule} color={PURPLE} selected={selected} onSelect={select} avgBed={avgBed} avgWake={avgWake} />
              </div>
            </>
          ) : (
          <>
          <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {span === 'day' ? 'Par nuit' : `Moyenne par nuit, ${span === 'week' ? 'par semaine' : 'par mois'}`} · {RANGE[span]}
          </p>
          <p className="mt-0.5 text-[26px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{avg !== null ? fmt(avg) : '—'}
            <span className="ml-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>en moyenne</span>
          </p>
          <div className="mt-3">
            <TouchChart data={data} color={PURPLE} fmt={fmt} selected={selected} onSelect={select} avg={vals.length > 1 ? avg : null}
              time={metric !== 'score'} />
          </div>
          </>
          )}
          {span === 'day' && metric === 'duration' && data.some(d => d.stack) && (
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
              {PHASES.filter(p => p.id !== 'awake').map(p => (
                <span key={p.id} className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />{p.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {periodDays.length > 1 && (
        <div>
          <h3 className="px-1 pb-2 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>Phases en moyenne · {RANGE[span]}</h3>
          <div className="grid grid-cols-2 gap-2">
            {PHASES.map(p => {
              const v = periodDays.map(p.get).filter((x): x is number => !!x);
              return <Stat key={p.id} label={p.label} value={v.length ? hmShort(v.reduce((a, b) => a + b, 0) / v.length) : '—'} color={p.color} sub="par nuit" />;
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function GlanceDetail({ id, ctx, onClose, onOpenWorkout }: { id: string | null; ctx: GlanceCtx; onClose: () => void; onOpenWorkout?: (w: HevyWorkout) => void }) {
  const t = id ? tileById(id) : undefined;
  return (
    <BottomSheet open={!!t} onClose={onClose} header={t && <Header t={t} ctx={ctx} />} z={55}>
      {t?.detail?.kind === 'sleep' && <SleepDetail key={t.id} ctx={ctx} metric={t.detail.metric} />}
      {t?.series && !t.detail && <SeriesDetail key={t.id} t={t} s={t.series} ctx={ctx} onOpenWorkout={onOpenWorkout} />}
    </BottomSheet>
  );
}
