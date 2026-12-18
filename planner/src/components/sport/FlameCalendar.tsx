// Calendrier de la flamme (façon Duolingo) : semaines en feu (au moins une séance) surlignées, ronds des séances,
// navigation par mois ; toucher un jour montre ses séances, qu'on peut ouvrir.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CornerUpLeft, Flame } from 'lucide-react';
import { addDays, addMonths, endOfMonth, format, isSameMonth, parseISO, startOfMonth } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { applyGroups } from '@/sport/groups';
import { toLocalDateStr } from '@/lib/dateUtils';
import { workoutDate, type HevyWorkout } from '@/sport/hevy';
import { assignWorkouts, dayStates, flame, flameRecord, mondayOf, weekDates, weekLit, weekSessions, type Session } from '@/sport/plan';
import { sportMeta } from '@/sport/icons';
import { BottomSheet } from './BottomSheet';
import { paleOf } from '@/components/agenda/WeekStrip';
import { ActivityLine } from './ActivityLine';
import { MemoriesGrid, MemoryThumb, MemoryViewer, memoriesOf, type Memory } from './Memories';

const GREY = '#8E8E93';
/** Indicateurs de flamme (chiffres, petite flamme) : toujours orange ; ronds et fonds : couleur des réglages */
const FLAME = '#FF9F0A';
const hatch = (c: string) => `repeating-linear-gradient(135deg, ${c}66 0 2px, transparent 2px 5px)`;

export function FlameCalendar({ open, onClose, onOpenSession, onOpenWorkout }: {
  open: boolean; onClose: () => void;
  onOpenSession: (s: Session) => void;
  onOpenWorkout: (w: HevyWorkout, pager?: HevyWorkout[]) => void;
}) {
  const accent = useAppStore(s => s.settings.accentColor);
  const tasks = useAppStore(s => s.tasks);
  const plan = useSportStore(s => s.plan);
  const workouts = useSportStore(s => s.workouts);
  const units = useMemo(() => applyGroups(workouts, plan.groups), [workouts, plan.groups]);
  const today = toLocalDateStr();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [picked, setPicked] = useState<string | null>(null);
  // Hevy relié : vue « Souvenirs » (photos) et calendrier qui défile, avec les photos à la place des ronds
  const hevy = useSportStore(s => s.connected);
  const [view, setView] = useState<'cal' | 'mem'>('cal');
  const [viewer, setViewer] = useState<string | null>(null);
  const memories = useMemo(() => memoriesOf(units), [units]);
  const memByDay = useMemo(() => {
    const m = new Map<string, Memory[]>();
    for (const x of memories) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    return m;
  }, [memories]);
  // Mois affichés en défilement : depuis le début du planning (ou la 1re photo), 24 mois au plus
  const months = useMemo(() => {
    const now = startOfMonth(new Date());
    const firsts = [plan.since, memories[0]?.date].filter(Boolean).map(d => startOfMonth(parseISO(d!)));
    let first = firsts.length ? new Date(Math.min(...firsts.map(d => d.getTime()))) : now;
    if (first < addMonths(now, -23)) first = addMonths(now, -23);
    const out: Date[] = [];
    for (let m = first; m <= now; m = addMonths(m, 1)) out.push(m);
    return out.length ? out : [now];
  }, [plan.since, memories]);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !hevy) return;
    const id = window.setTimeout(() => bottomRef.current?.scrollIntoView({ block: 'end' }), 80);
    return () => window.clearTimeout(id);
  }, [open, hevy, view]);

  // Semaines (lundi → dimanche) qui touchent le mois affiché
  const weeks = useMemo(() => {
    const out: string[][] = [];
    for (let m = mondayOf(month); m <= endOfMonth(month); m = addDays(m, 7)) out.push(weekDates(m));
    return out;
  }, [month]);
  // Jours de séance « puzzle » : jour prévu couvert par une séance faite ce jour-là (couleur d'accent des réglages)
  const { pieceDays, catchUpDays } = useMemo(() => {
    const { byPlanned } = assignWorkouts(plan, units);
    const entries = [...byPlanned.entries()];
    return {
      pieceDays: new Set(entries.filter(([d, w]) => workoutDate(w) === d).map(([d]) => d)),
      // Séance qui rattrape (ou avance) une séance prévue un autre jour : même couleur, avec une petite flèche blanche
      catchUpDays: new Set(entries.filter(([d, w]) => workoutDate(w) !== d).map(([, w]) => workoutDate(w))),
    };
  }, [plan, units]);
  // Séances non prévues : version pâle de la couleur d'accent, quelle qu'elle soit (comme la frise de l'onglet)
  const extraColor = paleOf(accent);
  const weeksOf = (mo: Date) => {
    const out: string[][] = [];
    for (let m = mondayOf(mo); m <= endOfMonth(mo); m = addDays(m, 7)) out.push(weekDates(m));
    return out;
  };
  const allWeeks = useMemo(() => (hevy ? months.flatMap(weeksOf) : weeks), [hevy, months, weeks]); // eslint-disable-line react-hooks/exhaustive-deps
  const states = useMemo(() => dayStates(plan, units, allWeeks.flat(), today), [plan, units, allWeeks, today]);
  const fl = useMemo(() => flame(plan, units, today), [plan, units, today]);
  const record = useMemo(() => flameRecord(plan, units, today), [plan, units, today]);
  // Règle de la flamme : une semaine est en feu dès qu'elle compte au moins une séance
  const litWeeks = useMemo(() => new Set(allWeeks.map(w => w[0]).filter(m => weekLit(plan, units, m))), [allWeeks, plan, units]);
  const thisWeek = weekDates(mondayOf(new Date()));
  const weekCount = units.filter(w => thisWeek.includes(workoutDate(w))).length;
  const daySessions = useMemo(() => {
    if (!picked) return [];
    return weekSessions(plan, units, tasks, weekDates(mondayOf(parseISO(picked))), today)
      .filter(s => s.plannedDate === picked || (s.workout && workoutDate(s.workout) === picked));
  }, [picked, plan, units, tasks, today]);
  const canNext = startOfMonth(addMonths(month, 1)) <= startOfMonth(new Date());

  const header = (
    <div className="px-5 pb-3">
      <h2 className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>Flamme</h2>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { v: fl.count, l: `semaine${fl.count > 1 ? 's' : ''} en feu`, c: fl.count > 0 ? FLAME : 'var(--text-primary)' },
          { v: weekCount, l: `séance${weekCount > 1 ? 's' : ''} cette semaine`, c: 'var(--text-primary)' },
          // La série en cours égale ou bat le record : le record s'allume aussi
          { v: record, l: 'record', c: fl.count > 0 && fl.count >= record ? FLAME : 'var(--text-primary)' },
        ].map(x => (
          <div key={x.l} className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <p className="text-[20px] font-bold tabular-nums" style={{ color: x.c }}>{x.v}</p>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{x.l}</p>
          </div>
        ))}
      </div>
    </div>
  );

  const dayList = picked ? (
          <div className="mt-5 space-y-2">
            <p className="text-sm font-semibold first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>
              {format(parseISO(picked), 'EEEE d MMMM', { locale: fr })}
            </p>
            {daySessions.length ? daySessions.map(s => {
              const w = s.workout;
              if (w?.members) return (
                <div key={s.key} className="space-y-1.5 rounded-2xl p-2" style={{ backgroundColor: 'var(--bg-card)', boxShadow: 'inset 0 0 0 1px var(--bg-secondary)' }}>
                  <p className="px-2 pt-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{w.title} · {w.members.length} activités</p>
                  {w.members.map(m => (
                    <button key={m.id} type="button" className="block w-full" onClick={() => onOpenWorkout(m, w.members)}>
                      <ActivityLine w={m} />
                    </button>
                  ))}
                </div>
              );
              if (w) return (
                <button key={s.key} type="button" className="block w-full" onClick={() => onOpenWorkout(w)}><ActivityLine w={w} /></button>
              );
              const meta = sportMeta(s.type);
              return (
                <button key={s.key} type="button" onClick={() => onOpenSession(s)}
                  className="flex w-full items-center gap-3 rounded-2xl p-3 text-left" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ backgroundColor: `${accent}26` }}>
                    <meta.Icon size={18} color={accent} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{s.task?.title ?? meta.title}</p>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{s.state === 'missed' ? 'Manquée' : 'Prévue'}</p>
                  </div>
                </button>
              );
            }) : (
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Aucune séance ce jour-là.</p>
            )}
          </div>
  ) : null;

  const renderWeeks = (ws: string[][], mo: Date) => (
        <div className="mt-1 space-y-1.5">
          {ws.map(days => {
            const lit = litWeeks.has(days[0]);
            return (
              <div key={days[0]} className="relative grid grid-cols-7 rounded-full py-1"
                style={{ backgroundColor: lit ? `${accent}2E` : 'transparent' }}>
                {lit && <Flame size={12} color={FLAME} fill={FLAME} className="absolute -left-3.5 top-1/2 -translate-y-1/2" />}
                {days.map(d => {
                  const inMonth = isSameMonth(parseISO(d), mo);
                  const mems = hevy ? memByDay.get(d) : undefined;
                  if (mems && inMonth) return (
                    // Même taille et même forme que les ronds des autres jours : la grille reste régulière
                    <div key={d} className="relative mx-auto h-9 w-9">
                      <MemoryThumb m={mems[0]} count={mems.length} accent={accent} className="h-full w-full rounded-full"
                        onClick={() => setViewer(mems[0].url)} />
                      {(pieceDays.has(d) || catchUpDays.has(d)) && (
                        <span className="pointer-events-none absolute -inset-[3px] rounded-full" style={{ boxShadow: `0 0 0 2px ${accent}` }} />
                      )}
                    </div>
                  );
                  if (hevy && !inMonth) return <span key={d} />;
                  const st = states[d] ?? 'none';
                  const piece = pieceDays.has(d) || catchUpDays.has(d);
                  const circle = st === 'done' ? { backgroundColor: piece ? accent : extraColor, color: piece ? '#FFFFFF' : '#1C1C1E' }
                    : st === 'planned' ? { boxShadow: `inset 0 0 0 2px ${accent}` }
                    : st === 'missed' ? { backgroundImage: hatch(accent), boxShadow: `inset 0 0 0 2px ${accent}` }
                    : st === 'moved' ? { backgroundImage: hatch(GREY), boxShadow: `inset 0 0 0 1.5px ${GREY}99` }
                    : {};
                  return (
                    <button key={d} type="button" onClick={() => setPicked(p => (p === d ? null : d))}
                      className="relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold tabular-nums"
                      style={{
                        ...circle, opacity: inMonth ? 1 : 0.3,
                        color: (circle as { color?: string }).color ?? (d === today ? accent : 'var(--text-primary)'),
                        outline: picked === d ? '2px solid var(--text-primary)' : 'none', outlineOffset: 2,
                      }}>
                      {format(parseISO(d), 'd')}
                      {st === 'done' && catchUpDays.has(d) && !pieceDays.has(d) && (
                        <CornerUpLeft size={11} color="#FFFFFF" strokeWidth={3} aria-label="rattrapage"
                          className="absolute -right-[3px] -top-[3px]" />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
  );

  return (
    <BottomSheet open={open} onClose={() => { setPicked(null); onClose(); }} header={header}>
      <div className="px-5 pb-10">
        {hevy ? (
          <>
            {/* Souvenirs (photos seules) ou Calendrier (les photos remplacent les ronds) */}
            <div className="sticky top-0 z-10 -mx-5 px-5 pb-2 pt-1" style={{ backgroundColor: 'var(--bg-card)' }}>
              <div className="flex rounded-full p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                {([['mem', 'Souvenirs'], ['cal', 'Calendrier']] as const).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => { setPicked(null); setView(v); }} aria-pressed={view === v}
                    className="flex-1 rounded-full py-2 text-sm font-semibold"
                    style={view === v ? { backgroundColor: accent, color: '#FFFFFF' } : { color: 'var(--text-primary)' }}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {view === 'mem' ? (
              <MemoriesGrid memories={memories} accent={accent} onOpen={m => setViewer(m.url)} />
            ) : months.map(mo => (
              <div key={mo.toISOString()} className="pb-5">
                <p className="pb-1 pt-2 text-[17px] font-bold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>
                  {format(mo, 'MMMM yyyy', { locale: fr })}
                </p>
                <div className="mt-1 grid grid-cols-7 text-center text-[11px] font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}
        </div>
                {renderWeeks(weeksOf(mo), mo)}
                {picked && isSameMonth(parseISO(picked), mo) && dayList}
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        ) : (
          <>
        <div className="flex items-center justify-between py-2">
          <button type="button" aria-label="Mois précédent" onClick={() => { setPicked(null); setMonth(m => addMonths(m, -1)); }}
            className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <ChevronLeft size={18} style={{ color: 'var(--text-primary)' }} />
          </button>
          <p className="text-[17px] font-bold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>
            {format(month, 'MMMM yyyy', { locale: fr })}
          </p>
          <button type="button" aria-label="Mois suivant" disabled={!canNext} onClick={() => { setPicked(null); setMonth(m => addMonths(m, 1)); }}
            className="flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-30" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <ChevronRight size={18} style={{ color: 'var(--text-primary)' }} />
          </button>
        </div>

        <div className="mt-1 grid grid-cols-7 text-center text-[11px] font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}
        </div>
        {renderWeeks(weeks, month)}
          </>
        )}
        {!hevy && picked && dayList}
      </div>
      <MemoryViewer memories={memories} startUrl={viewer} accent={accent} onClose={() => setViewer(null)}
        onOpenWorkout={w => onOpenWorkout(w)} />
    </BottomSheet>
  );
}
