// Statistiques par exercice : liste filtrable, tendance par rapport à la séance précédente,
// et fiche avec courbe (semaines / mois / année) et records datés.
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, BarChart3, ChevronDown } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useAppStore } from '@/store/useAppStore';
import { toLocalDateStr } from '@/lib/dateUtils';
import { RunnerIcon } from '@/sport/icons';
import {
  buckets, CATEGORY_LABEL, formatDelta, improvedMetrics, METRICS, records, trendOf,
  type ExCategory, type ExerciseInfo, type Period,
} from '@/sport/progress';
import { BottomSheet } from './BottomSheet';
import { ExerciseThumb } from './ExerciseThumb';
import { TouchChart, type ChartPoint } from './TouchChart';

const GREEN = '#30D158';
const RED = '#F27979';

function ExIcon({ ex, accent, size = 40 }: { ex: ExerciseInfo; accent: string; size?: number }) {
  return (
    <ExerciseThumb title={ex.title} thumb={ex.thumb} accent={accent} size={size}
      fallback={ex.kind === 'run' ? <RunnerIcon size={size * 0.5} color="#FFFFFF" /> : undefined} />
  );
}

function TrendBadge({ ex }: { ex: ExerciseInfo }) {
  const t = trendOf(ex);
  if (!t) return null;
  const c = t.better ? GREEN : RED;
  const Icon = t.better ? ArrowUp : ArrowDown;
  return (
    <span className="flex flex-shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-xs font-semibold tabular-nums"
      style={{ backgroundColor: `${c}26`, color: c }}>
      <Icon size={12} strokeWidth={3} /> {formatDelta(t)}
    </span>
  );
}

function ExerciseDetail({ ex, onClose }: { ex: ExerciseInfo | null; onClose: () => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const [period, setPeriod] = useState<Period>('session');
  const [metricId, setMetricId] = useState<string | null>(null);
  const today = toLocalDateStr();
  const metrics = ex ? METRICS[ex.kind] : [];
  const metric = metrics.find(m => m.id === metricId) ?? metrics[0];
  // Progrès de la dernière séance, mis en valeur seulement le jour même
  const last = ex?.points[ex.points.length - 1];
  const improved = ex && last?.date === today ? improvedMetrics(ex) : [];
  const data = ex && metric ? buckets(ex, metric, period, today) : [];
  const lastWithValue = data.map(d => d.value !== null).lastIndexOf(true);
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked !== null && data[picked]?.value != null ? picked : lastWithValue;
  // Nouvel exercice, nouvelle mesure ou nouvelle période : on revient à la plus récente
  useEffect(() => { setPicked(null); }, [ex?.key, metric?.id, period]);
  useEffect(() => { setMetricId(null); }, [ex?.key]);
  const titleOf = (d: typeof data[number]) => (period === 'session' ? format(parseISO(d.date!), 'EEE d MMM yyyy', { locale: fr }).replace(/\./g, '')
    : period === 'week' ? `semaine du ${format(parseISO(d.key), 'd MMM', { locale: fr }).replace(/\./g, '')}`
    : period === 'month' ? format(parseISO(`${d.key}-01`), 'MMMM yyyy', { locale: fr }) : d.key);
  const points: ChartPoint[] = data.map(d => ({ key: d.key, axis: d.label, title: titleOf(d), value: d.value }));
  const vals = data.map(d => d.value).filter((v): v is number => v !== null);
  const avg = vals.length > 1 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const recs = ex ? records(ex) : [];

  const header = ex && (
    <div className="flex items-center gap-3 px-5 pb-2">
      <ExIcon ex={ex} accent={accent} size={44} />
      <div className="min-w-0">
        <h2 className="truncate text-[22px] font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>{ex.title}</h2>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {CATEGORY_LABEL[ex.category] !== ex.title ? `${CATEGORY_LABEL[ex.category]} · ` : ''}{ex.muscle ? `${ex.muscle} · ` : ''}{ex.points.length} séance{ex.points.length > 1 ? 's' : ''}
        </p>
      </div>
    </div>
  );

  return (
    <BottomSheet open={!!ex} onClose={onClose} header={header} z={55}>
      {ex && metric && (
        <div className="px-5 pb-10">
          {improved.length > 0 && (
            <div className="mt-2 flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold"
              style={{ backgroundColor: `${GREEN}26`, color: GREEN }}>
              <ArrowUp size={16} strokeWidth={3} /> Tu as progressé aujourd'hui sur {improved.length} mesure{improved.length > 1 ? 's' : ''}
            </div>
          )}

          <div className="mt-4 flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            {([['session', 'Séances'], ['week', 'Semaines'], ['month', 'Mois'], ['year', 'Année']] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setPeriod(id)}
                className="flex-1 rounded-lg py-2 text-sm font-semibold"
                style={{ backgroundColor: period === id ? 'var(--bg-card)' : 'transparent', color: period === id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                {label}
              </button>
            ))}
          </div>

          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1 scroll-touch">
            {metrics.map(m => {
              const on = m.id === metric.id;
              const up = improved.includes(m.id);
              return (
                <button key={m.id} type="button" onClick={() => setMetricId(m.id)}
                  className="flex flex-shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
                  style={{
                    backgroundColor: on ? accent : 'var(--bg-secondary)', color: on ? '#FFFFFF' : 'var(--text-primary)',
                    boxShadow: up ? `inset 0 0 0 2px ${GREEN}` : undefined,
                  }}>
                  {up && <ArrowUp size={12} strokeWidth={3} color={on ? '#FFFFFF' : GREEN} />}
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {metric.label} · {period === 'session' ? `${data.length} dernière${data.length > 1 ? 's' : ''} séance${data.length > 1 ? 's' : ''}`
                : `${metric.agg === 'sum' ? 'total' : metric.agg === 'avg' ? 'moyenne' : 'meilleure séance'} par ${period === 'week' ? 'semaine' : period === 'month' ? 'mois' : 'année'}`}
            </p>
            <div className="mt-3">
              <TouchChart data={points} color={improved.includes(metric.id) ? GREEN : accent} fmt={metric.fmt} selected={selected} onSelect={setPicked}
                avg={period === 'session' ? avg : null} time={['pace', 'totalDuration', 'maxDuration'].includes(metric.id)} />
            </div>
          </div>

          <h3 className="mt-6 text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>Records</h3>
          <div className="mt-2 space-y-2">
            {recs.map(r => {
              const up = improved.includes(r.metric.id) && r.date === today;
              return (
                <div key={r.metric.id} className="flex items-center justify-between gap-3 rounded-xl px-4 py-3"
                  style={{ backgroundColor: up ? `${GREEN}26` : 'var(--bg-secondary)' }}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{r.metric.label}</p>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{format(parseISO(r.date), 'd MMM yyyy', { locale: fr })}</p>
                  </div>
                  <span className="flex items-center gap-1 text-[17px] font-bold tabular-nums" style={{ color: up ? GREEN : 'var(--text-primary)' }}>
                    {up && <ArrowUp size={14} strokeWidth={3} />}{r.metric.fmt(r.value)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}

type Filter = { kind: 'all' } | { kind: 'cat'; value: ExCategory } | { kind: 'muscle'; value: string };

export function ExerciseStats({ exercises, openKey, onOpen }: { exercises: ExerciseInfo[]; openKey: string | null; onOpen: (key: string | null) => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<Filter>({ kind: 'all' });
  const [all, setAll] = useState(false);

  const cats = useMemo(() => [...new Set(exercises.map(e => e.category))], [exercises]);
  const muscles = useMemo(() => [...new Set(exercises.map(e => e.muscle).filter((m): m is string => !!m))].sort(), [exercises]);
  // Du plus récent au plus ancien (dernière séance de chaque exercice)
  const list = exercises
    .filter(e => filter.kind === 'all' || (filter.kind === 'cat' ? e.category === filter.value : e.muscle === filter.value))
    .sort((a, b) => (b.points[b.points.length - 1]?.start ?? '').localeCompare(a.points[a.points.length - 1]?.start ?? ''));
  const shown = all ? list : list.slice(0, 8);
  const open = exercises.find(e => e.key === openKey) ?? null;

  if (!exercises.length) return null;
  const chip = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} type="button" onClick={onClick} className="flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold"
      style={{ backgroundColor: on ? accent : 'var(--bg-secondary)', color: on ? '#FFFFFF' : 'var(--text-primary)' }}>
      {label}
    </button>
  );

  return (
    <div className="rounded-2xl" style={{ backgroundColor: 'var(--bg-card)' }}>
      <button type="button" onClick={() => setExpanded(v => !v)} className="flex w-full items-center gap-3 p-4 text-left">
        <BarChart3 size={18} style={{ color: accent }} />
        <span className="flex-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>Statistiques par exercice</span>
        <ChevronDown size={16} className="transition-transform" style={{ color: 'var(--text-secondary)', transform: expanded ? 'rotate(180deg)' : 'none' }} />
      </button>
      {expanded && (
        <div className="space-y-2 px-4 pb-3">
          <div className="no-scrollbar flex gap-2 overflow-x-auto scroll-touch">
            {chip(filter.kind === 'all', 'Tout', () => setFilter({ kind: 'all' }))}
            {cats.map(c => chip(filter.kind === 'cat' && filter.value === c, CATEGORY_LABEL[c], () => setFilter({ kind: 'cat', value: c })))}
          </div>
          {muscles.length > 0 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto scroll-touch">
              {muscles.map(m => chip(filter.kind === 'muscle' && filter.value === m, m, () => setFilter({ kind: 'muscle', value: m })))}
            </div>
          )}
        </div>
      )}
      {expanded && <div className="space-y-2 px-3 pb-3">
        {shown.map(ex => (
          <button key={ex.key} type="button" onClick={() => onOpen(ex.key)}
            className="flex h-[64px] w-full items-center gap-3 rounded-xl px-3 text-left" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <ExIcon ex={ex} accent={accent} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{ex.title}</p>
              <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                {CATEGORY_LABEL[ex.category] !== ex.title ? `${CATEGORY_LABEL[ex.category]} · ` : ''}{ex.muscle ? `${ex.muscle} · ` : ''}{ex.points.length} séance{ex.points.length > 1 ? 's' : ''}
              </p>
            </div>
            <TrendBadge ex={ex} />
          </button>
        ))}
        {list.length > 8 && (
          <button type="button" onClick={() => setAll(v => !v)}
            className="mx-auto flex items-center gap-1 px-3 py-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            {all ? 'Voir moins' : `Voir les ${list.length} exercices`}
            <ChevronDown size={14} style={{ transform: all ? 'rotate(180deg)' : 'none' }} />
          </button>
        )}
      </div>}
      <ExerciseDetail ex={open} onClose={() => onOpen(null)} />
    </div>
  );
}
