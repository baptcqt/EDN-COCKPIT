// Feuille (A) d'une séance : détail façon Hevy si elle est faite, sinon invitation à la planifier.
import { usePhotoSrc } from '@/lib/photos';
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity, BatteryMedium, BicepsFlexed, CalendarPlus, Dumbbell, ExternalLink, FileText, Flame, Footprints, Gauge, Heart,
  HeartPulse, Layers, MapPin, Mountain, Pencil, Repeat, Route, Timer, TrendingUp, Weight, Wind, Zap, type LucideIcon,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { formatMinutes, workoutStats, type GarminSummary, type HevySet, type HevyTemplate, type HevyWorkout } from '@/sport/hevy';
import { sportMeta } from '@/sport/icons';
import { MUSCLE_GROUPS } from '@/sport/progress';
import type { Session } from '@/sport/plan';
import { BottomSheet } from './BottomSheet';
import { ExerciseThumb } from './ExerciseThumb';
import { openHevy, planSession } from './sportActions';


function muscleSplit(w: HevyWorkout, templates: Record<string, HevyTemplate>) {
  const score = new Map<string, number>();
  for (const e of w.exercises) {
    const t = templates[e.exercise_template_id];
    if (!t) continue;
    const n = e.sets.filter(s => s.type !== 'warmup').length;
    const add = (m: string | null, f: number) => {
      if (!m) return;
      const g = MUSCLE_GROUPS[m] ?? 'Autre';
      score.set(g, (score.get(g) ?? 0) + n * f);
    };
    add(t.primary, 1);
    t.secondary.forEach(m => add(m, 0.5));
  }
  const total = [...score.values()].reduce((a, b) => a + b, 0);
  return [...score.entries()].map(([g, v]) => ({ g, pct: total ? Math.round((v / total) * 100) : 0 })).sort((a, b) => b.pct - a.pct);
}

function formatSeconds(sec: number) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return m ? `${m}min ${s}s` : `${s}s`;
}

type Column = 'weight' | 'reps' | 'duration' | 'distance';
function columnOf(sets: HevySet[]): Column {
  if (sets.some(s => s.weight_kg !== null && s.reps !== null)) return 'weight';
  if (sets.some(s => s.distance_meters)) return 'distance';
  if (sets.some(s => s.duration_seconds) && !sets.some(s => s.reps)) return 'duration';
  return 'reps';
}
const COLUMN_LABEL: Record<Column, string> = { weight: 'Poids et répétitions', reps: 'Réps', duration: 'Durée', distance: 'Distance' };

function setValue(s: HevySet, col: Column) {
  if (col === 'weight') return `${s.weight_kg ?? 0} kg x ${s.reps ?? 0}`;
  if (col === 'distance') return `${((s.distance_meters ?? 0) / 1000).toFixed(2)} km${s.duration_seconds ? ` · ${formatSeconds(s.duration_seconds)}` : ''}`;
  if (col === 'duration') return formatSeconds(s.duration_seconds ?? 0);
  return String(s.reps ?? 0);
}

const SET_BADGE: Record<string, { label: string; color: string }> = {
  warmup: { label: 'É', color: '#F5A524' },
  dropset: { label: 'D', color: '#A855F7' },
  failure: { label: 'F', color: '#F27979' },
};

const ZONE_COLORS = ['#8E8E93', '#3B82F6', '#30D158', '#FF9F0A', '#F27979'];
const ZONE_NAMES = ['Échauffement', 'Facile', 'Aérobie', 'Seuil', 'Maximum'];
const C = { summary: '#0A84FF', cardio: '#FF453A', effort: '#FF9F0A', stride: '#30D158', energy: '#FFD60A', muscle: '#BF5AF2' };

type Cell = { Icon: LucideIcon; label: string; value: string };

/** Bloc titré (icône de couleur) avec ses mesures sur 3 colonnes */
function Block({ title, Icon, color, cells, children }: { title: string; Icon: LucideIcon; color: string; cells?: Cell[]; children?: ReactNode }) {
  if (!cells?.length && !children) return null;
  return (
    <section className="mt-6">
      <h3 className="flex items-center gap-2 text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>
        <span className="flex h-6 w-6 items-center justify-center rounded-lg" style={{ backgroundColor: `${color}26` }}>
          <Icon size={14} color={color} strokeWidth={2.4} />
        </span>
        {title}
      </h3>
      {cells && cells.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-4">
          {cells.map(c => (
            <div key={c.label} className="min-w-0">
              <p className="flex items-center gap-1 truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                <c.Icon size={12} className="flex-shrink-0" /> {c.label}
              </p>
              <p className="truncate text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>{c.value}</p>
            </div>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}

const cell = (ok: unknown, Icon: LucideIcon, label: string, value: string): Cell[] => (ok ? [{ Icon, label, value }] : []);

/** Cardio, effort et énergie mesurés par la montre */
function WatchBlocks({ g }: { g: GarminSummary }) {
  const zones = g.hrZones ?? null;
  const zTotal = zones ? zones.reduce((a, b) => a + b, 0) : 0;
  return (
    <>
      <Block title="Cardio" Icon={HeartPulse} color={C.cardio}
        cells={[...cell(g.avgHr, Heart, 'FC moyenne', `${Math.round(g.avgHr ?? 0)} bpm`), ...cell(g.maxHr, HeartPulse, 'FC max', `${Math.round(g.maxHr ?? 0)} bpm`),
          ...cell(g.avgRespiration, Wind, 'Respiration', `${Math.round(g.avgRespiration ?? 0)} /min`)]}>
        {zTotal > 0 && (
          <div className="mt-4 space-y-2">
            {zones!.map((z, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-[118px] flex-shrink-0 whitespace-nowrap text-xs" style={{ color: 'var(--text-secondary)' }}>Z{i + 1} · {ZONE_NAMES[i]}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  <div className="h-full rounded-full" style={{ width: `${Math.round((z / zTotal) * 100)}%`, backgroundColor: ZONE_COLORS[i] }} />
                </div>
                <span className="w-14 text-right text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>{Math.round(z / 60)} min</span>
              </div>
            ))}
          </div>
        )}
      </Block>
      <Block title="Effort" Icon={TrendingUp} color={C.effort} cells={[
        ...cell(g.trainingLoad, TrendingUp, 'Charge', String(Math.round(g.trainingLoad ?? 0))),
        ...cell(g.aerobicTE, Activity, 'Effet aérobie', (g.aerobicTE ?? 0).toFixed(1)),
        ...cell(g.anaerobicTE, Zap, 'Effet anaérobie', (g.anaerobicTE ?? 0).toFixed(1)),
        ...cell(g.bodyBattery, BatteryMedium, 'Body Battery', `${(g.bodyBattery ?? 0) > 0 ? '+' : ''}${Math.round(g.bodyBattery ?? 0)}`),
      ]} />
      <Block title="Énergie" Icon={Flame} color={C.energy} cells={[
        ...cell(g.calories, Flame, 'Calories', `${Math.round(g.calories ?? 0)} kcal`),
        ...cell(g.intensityMin, Timer, 'Min. intenses', String(Math.round(g.intensityMin ?? 0))),
      ]} />
    </>
  );
}

/** En-tête de la feuille : date, titre, lieu (on peut le tirer pour fermer) */
function WorkoutHeader({ w, source }: { w: HevyWorkout; source?: string }) {
  const location = w.garmin?.location ?? w.watch?.location;
  return (
    <div className="px-5 pb-1">
      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        {format(parseISO(w.start_time), "EEEE d MMM yyyy 'à' HH:mm", { locale: fr })}{source ? ` · ${source}` : ''}
      </p>
      <h2 className="mt-1 text-[24px] font-bold leading-tight tracking-tight" style={{ color: 'var(--text-primary)' }}>{w.title}</h2>
      {location && (
        <p className="mt-1 flex items-center gap-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <MapPin size={14} /> {location}
        </p>
      )}
    </div>
  );
}

function WorkoutDetail({ w, accent, onExercise }: { w: HevyWorkout; accent: string; onExercise?: (key: string) => void }) {
  const templates = useSportStore(s => s.templates);
  const [allMuscles, setAllMuscles] = useState(false);
  const st = workoutStats(w);
  const split = muscleSplit(w, templates);
  const shownSplit = allMuscles ? split : split.slice(0, 3);

  return (
    <div className="px-5 pb-10">
      {w.description && <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>{w.description}</p>}

      <Block title="Résumé" Icon={Dumbbell} color={C.summary} cells={[
        { Icon: Timer, label: 'Temps', value: formatMinutes(st.minutes) },
        st.volume ? { Icon: Weight, label: 'Volume', value: `${st.volume.toLocaleString('fr-FR')} kg` } : { Icon: Repeat, label: 'Réps', value: String(st.reps) },
        { Icon: Layers, label: 'Séries', value: String(st.sets) },
      ]} />

      {/* Photos et vidéos de la séance (ajoutées dans Hevy) */}
      <SessionMedia w={w} />

      {w.watch && <WatchBlocks g={w.watch} />}

      {split.length > 0 && (
        <Block title="Split musculaire" Icon={BicepsFlexed} color={C.muscle}>
          <div className="mt-3 space-y-2.5">
            {shownSplit.map(m => (
              <div key={m.g}>
                <p className="text-sm" style={{ color: 'var(--text-primary)' }}>{m.g}</p>
                <div className="mt-1 flex items-center gap-3">
                  <div className="h-2.5 rounded-full" style={{ width: `${Math.max(4, m.pct * 0.8)}%`, backgroundColor: accent }} />
                  <span className="text-sm tabular-nums" style={{ color: 'var(--text-secondary)' }}>{m.pct}%</span>
                </div>
              </div>
            ))}
          </div>
          {split.length > 3 && (
            <button type="button" onClick={() => setAllMuscles(v => !v)} className="mt-2 text-sm font-medium" style={{ color: accent }}>
              {allMuscles ? 'Voir moins' : `Voir ${split.length - 3} de plus`}
            </button>
          )}
        </Block>
      )}

      <div className="mt-6 flex items-center justify-between">
        <h3 className="text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>Entraînement</h3>
        <button type="button" onClick={openHevy} className="flex items-center gap-1 text-sm font-medium" style={{ color: accent }}>
          Ouvrir dans Hevy <ExternalLink size={14} />
        </button>
      </div>

      <div className="mt-2 space-y-5">
        {w.exercises.map((e, i) => {
          const col = columnOf(e.sets);
          const prev = w.exercises[i - 1];
          const showSuperset = e.superset_id != null && prev?.superset_id !== e.superset_id;
          let n = 0;
          return (
            <div key={`${e.index}-${e.exercise_template_id}-${i}`}>
              {showSuperset && (
                <span className="mb-2 inline-block rounded-md px-2 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: '#A855F7' }}>
                  Superset
                </span>
              )}
              <button type="button" onClick={() => onExercise?.(e.exercise_template_id || e.title)}
                className="flex w-full items-center gap-3 text-left" aria-label={`Statistiques : ${e.title}`}>
                <ExerciseThumb title={e.title} thumb={templates[e.exercise_template_id]?.thumb} accent={accent} />
                <p className="flex-1 text-[17px] font-semibold" style={{ color: accent }}>{e.title}</p>
                <TrendingUp size={16} style={{ color: 'var(--text-secondary)' }} />
              </button>
              {e.notes && (
                <p className="mt-2 flex items-start gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  <FileText size={15} className="mt-0.5 flex-shrink-0" /> {e.notes}
                </p>
              )}
              <div className="mt-2 flex px-3 py-1.5 text-[11px] font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                <span className="w-12">Série</span><span>{COLUMN_LABEL[col]}</span>
              </div>
              <div className="overflow-hidden rounded-xl">
                {e.sets.map((s, si) => {
                  const badge = SET_BADGE[s.type];
                  if (!badge) n++;
                  return (
                    <div key={si} className="flex px-3 py-2.5 text-[15px]"
                      style={{ backgroundColor: si % 2 ? 'var(--bg-secondary)' : 'transparent', color: 'var(--text-primary)' }}>
                      <span className="w-12 font-semibold" style={{ color: badge?.color ?? 'var(--text-primary)' }}>{badge?.label ?? n}</span>
                      <span className="tabular-nums">{setValue(s, col)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function paceOf(sec: number, meters: number) {
  if (!meters) return '—';
  const p = sec / (meters / 1000);
  return `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, '0')} /km`;
}

/** Activité Garmin (course, vélo…) : résumé, cardio, effort, foulée, énergie */
function GarminDetail({ w, accent }: { w: HevyWorkout; accent: string }) {
  const g = w.garmin!;
  const km = (g.distance ?? 0) / 1000;
  const isRun = /run|walk|hik|trail/.test(g.type);
  return (
    <div className="px-5 pb-10">
      {w.description && <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>{w.description}</p>}
      <Block title="Résumé" Icon={isRun ? Route : Gauge} color={C.summary} cells={[
        ...cell(km, Route, 'Distance', `${km.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`),
        { Icon: Timer, label: 'Durée', value: formatMinutes(Math.round(g.duration / 60)) },
        ...(isRun ? cell(km, Gauge, 'Allure moy.', paceOf(g.duration, g.distance ?? 0))
          : cell(g.avgSpeed, Gauge, 'Vitesse moy.', `${((g.avgSpeed ?? 0) * 3.6).toFixed(1)} km/h`)),
      ]} />
      <WatchBlocks g={g} />
      <Block title={isRun ? 'Foulée et terrain' : 'Terrain'} Icon={Footprints} color={C.stride} cells={[
        ...cell(g.avgCadence, Footprints, 'Cadence', `${Math.round(g.avgCadence ?? 0)} pas/min`),
        ...cell(g.elevationGain, Mountain, 'Dénivelé +', `${Math.round(g.elevationGain ?? 0)} m`),
        ...cell(g.maxSpeed && isRun, Gauge, 'Allure max', g.maxSpeed ? paceOf(1000 / g.maxSpeed, 1000) : '—'),
      ]} />
      <a href={`https://connect.garmin.com/modern/activity/${w.id.replace(/^g-/, '')}`} target="_blank" rel="noreferrer"
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold"
        style={{ backgroundColor: 'var(--bg-secondary)', color: accent }}>
        Ouvrir dans Garmin Connect <ExternalLink size={16} />
      </a>
    </div>
  );
}

/** Photos et vidéos d'une séance (Hevy, ou ajoutées avec l'activité : références « photo: ») */
function SessionMedia({ w }: { w: HevyWorkout }) {
  if (!w.media?.length) return null;
  const many = w.media.length > 1;
  return (
    <div className={`no-scrollbar mt-6 flex gap-2 overflow-x-auto scroll-touch ${many ? '-mx-5 px-5' : ''}`}>
      {w.media.map(m => (
        <div key={m.url} className="flex-shrink-0 overflow-hidden rounded-2xl"
          style={{ width: many ? '80%' : '100%', backgroundColor: 'var(--bg-secondary)' }}>
          {m.type === 'video'
            ? <video src={m.url} poster={m.thumbnail_url ?? undefined} controls playsInline preload="none" className="max-h-[420px] w-full object-cover" />
            : <SessionPhoto url={m.url} />}
        </div>
      ))}
    </div>
  );
}

function SessionPhoto({ url }: { url: string }) {
  const src = usePhotoSrc(url, true);
  return src ? <img src={src} alt="" loading="lazy" className="max-h-[420px] w-full object-cover" /> : <div className="aspect-[4/3] w-full" />;
}

/** Activité ajoutée à la main : résumé, note, et bouton pour la modifier */
function ManualDetail({ w, accent, onClose }: { w: HevyWorkout; accent: string; onClose: () => void }) {
  const openForm = useSportStore(s => s.openActivityForm);
  const g = w.garmin;
  const km = (g?.distance ?? 0) / 1000;
  return (
    <div className="px-5 pb-10">
      {w.description && <p className="mt-1 text-[15px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>{w.description}</p>}
      <Block title="Résumé" Icon={Timer} color={C.summary} cells={[
        { Icon: Timer, label: 'Durée', value: formatMinutes(workoutStats(w).minutes) },
        ...cell(km, Route, 'Distance', `${km.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`),
        ...cell(g?.calories, Flame, 'Calories', `${g?.calories ?? 0} kcal`),
      ]} />
      <SessionMedia w={w} />
      <button type="button" onClick={() => { onClose(); openForm(w); }}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold"
        style={{ backgroundColor: 'var(--bg-secondary)', color: accent }}>
        <Pencil size={16} /> Modifier ou supprimer
      </button>
    </div>
  );
}

/** Indicateur « 2/3 » d'une séance regroupée */
function PagerDots({ index, total, accent, onPick }: { index: number; total: number; accent: string; onPick: (i: number) => void }) {
  return (
    <div className="flex items-center justify-center gap-2 px-5 pb-2" onPointerDown={e => e.stopPropagation()}>
      {Array.from({ length: total }, (_, i) => (
        <button key={i} type="button" aria-label={`Activité ${i + 1}`} onClick={() => onPick(i)}
          className="h-2 rounded-full transition-all" style={{ width: i === index ? 18 : 8, backgroundColor: i === index ? accent : 'var(--text-secondary)', opacity: i === index ? 1 : 0.4 }} />
      ))}
      <span className="ml-1 text-xs font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>{index + 1}/{total}</span>
    </div>
  );
}

/** Feuille (A) : une séance prévue (session) ou une activité faite (workout).
 *  pager : les activités d'une séance regroupée, qu'on fait défiler d'un glissement latéral. */
export function SessionSheet({ session, workout, pager, onClose, onExercise }: {
  session?: Session | null; workout?: HevyWorkout | null; pager?: HevyWorkout[] | null; onClose: () => void;
  onExercise?: (key: string) => void;
}) {
  const accent = useAppStore(s => s.settings.accentColor);
  const pages = pager && pager.length > 1 ? pager : null;
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(0);
  useEffect(() => {
    setIndex(pages && workout ? Math.max(0, pages.findIndex(p => p.id === workout.id)) : 0);
  }, [workout?.id, pages?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (i: number) => {
    if (!pages || i < 0 || i >= pages.length || i === index) return;
    setDir(i > index ? 1 : -1);
    setIndex(i);
  };
  const w = pages ? pages[Math.min(index, pages.length - 1)] : workout ?? session?.workout ?? null;
  const meta = sportMeta(session?.type);
  const open = !!(w || session);
  const header = w ? (
    <div>
      {pages && <PagerDots index={index} total={pages.length} accent={accent} onPick={go} />}
      <WorkoutHeader w={w} source={w.manual ? 'Ajoutée à la main' : w.garmin ? 'Garmin' : undefined} />
    </div>
  )
    : session ? (
      <div className="flex items-center gap-3 px-5 pb-1">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ backgroundColor: `${accent}26` }}>
          <meta.Icon size={24} color={accent} />
        </div>
        <div>
          <h2 className="text-[22px] font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>{session.task?.title ?? meta.title}</h2>
          <p className="text-sm first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>
            {session.plannedDate && format(parseISO(session.plannedDate), 'EEEE d MMMM', { locale: fr })}
          </p>
        </div>
      </div>
    ) : null;
  const detail = (x: HevyWorkout) => (x.manual ? <ManualDetail w={x} accent={accent} onClose={onClose} /> : x.garmin ? <GarminDetail w={x} accent={accent} /> : <WorkoutDetail w={x} accent={accent} onExercise={onExercise} />);
  return (
    <BottomSheet open={open} onClose={onClose} header={header}>
      {w ? (pages ? (
        <div className="overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div key={w.id} custom={dir}
              variants={{ enter: (d: number) => ({ x: d * 320, opacity: 0 }), center: { x: 0, opacity: 1 }, exit: (d: number) => ({ x: -d * 320, opacity: 0 }) }}
              initial="enter" animate="center" exit="exit" transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.25}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60 || info.velocity.x < -400) go(index + 1);
                else if (info.offset.x > 60 || info.velocity.x > 400) go(index - 1);
              }}>
              {detail(w)}
            </motion.div>
          </AnimatePresence>
        </div>
      ) : detail(w)) : session && (
        <div className="px-5 pb-10">
          <div className="mt-4 rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>Séance pas encore faite</p>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
              {session.task?.date && session.task.startTime
                ? `Prévue le ${format(parseISO(session.task.date), 'EEEE d MMMM', { locale: fr })} à ${session.task.startTime}.`
                : "Elle n'a pas encore d'horaire dans l'agenda."}
            </p>
          </div>
          <button type="button" onClick={() => { onClose(); planSession(session); }}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold text-white"
            style={{ backgroundColor: accent }}>
            <CalendarPlus size={18} />
            {session.task?.startTime ? 'Modifier la planification' : 'Appuyer pour planifier'}
          </button>
          <button type="button" onClick={openHevy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold"
            style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
            <ExternalLink size={18} /> Ouvrir Hevy
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
