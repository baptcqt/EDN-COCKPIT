// Version bureau : vue Semaine en 7 colonnes (6 h → minuit).
// Une tâche se glisse à la souris vers un autre jour ou une autre heure (pas de 15 min).
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { getTasksForDate, getWeekDays, minutesToTime, timeToMinutes, toLocalDateStr } from '@/lib/dateUtils';
import type { TaskItem } from '@/types';
import { canMove, draggedTaskId, isTaskDrag, startTaskDrag } from './dnd';

const START_H = 6;
const END_H = 24;
const HOUR_PX = 52;
const SNAP = 15;

function useNowMinutes() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return { today: toLocalDateStr(now), minutes: now.getHours() * 60 + now.getMinutes() };
}

export function WeekView() {
  const { tasks, settings, selectedDate, setSelectedDate, openEditModal, openCreateModal, rescheduleTask, toggleTaskComplete } = useAppStore(
    useShallow(s => ({
      tasks: s.tasks, settings: s.settings, selectedDate: s.selectedDate, setSelectedDate: s.setSelectedDate,
      openEditModal: s.openEditModal, openCreateModal: s.openCreateModal, rescheduleTask: s.rescheduleTask,
      toggleTaskComplete: s.toggleTaskComplete,
    }))
  );
  const accent = settings.accentColor;
  const days = useMemo(
    () => getWeekDays(parseISO(selectedDate), settings.firstDayOfWeek !== 'sunday').map(d => toLocalDateStr(d)),
    [selectedDate, settings.firstDayOfWeek]
  );
  const { today, minutes: nowMin } = useNowMinutes();
  const scroller = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<{ day: string; min: number } | null>(null);

  // Ouverture : la grille montre la matinée (ou l'heure actuelle)
  useEffect(() => {
    const target = days.includes(today) ? Math.max(START_H * 60, nowMin - 90) : 8 * 60;
    scroller.current?.scrollTo({ top: ((target - START_H * 60) / 60) * HOUR_PX });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const minuteAt = (e: React.DragEvent | React.MouseEvent, col: HTMLElement) => {
    const y = e.clientY - col.getBoundingClientRect().top;
    const m = START_H * 60 + Math.round(((y / HOUR_PX) * 60) / SNAP) * SNAP;
    return Math.max(START_H * 60, Math.min(END_H * 60 - SNAP, m));
  };

  const shiftWeek = (n: number) => setSelectedDate(toLocalDateStr(addDays(parseISO(selectedDate), 7 * n)));

  const byDay = days.map(d => {
    const list = getTasksForDate(tasks, d);
    return {
      date: d,
      timed: list.filter(t => t.startTime && !t.isAllDay),
      untimed: list.filter(t => !t.startTime || t.isAllDay),
    };
  });

  // Tâches qui se chevauchent : côte à côte (colonnes) plutôt qu'empilées
function lanes(list: TaskItem[]) {
  const items = list
    .map(t => { const s = timeToMinutes(t.startTime!); return { t, s, e: s + Math.max(t.durationMinutes, 15) }; })
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out = new Map<string, { lane: number; of: number }>();
  let cluster: typeof items = [];
  let clusterEnd = -1;
  const flush = () => {
    const ends: number[] = [];
    const placed = cluster.map(it => {
      let lane = ends.findIndex(e => e <= it.s);
      if (lane < 0) { lane = ends.length; ends.push(it.e); } else ends[lane] = it.e;
      return { id: it.t.id, lane };
    });
    placed.forEach(p => out.set(p.id, { lane: p.lane, of: ends.length }));
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.s >= clusterEnd) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  if (cluster.length) flush();
  return out;
}

const done = (t: TaskItem, d: string) => (t.recurrence !== 'none' ? (t.completedDates ?? []).includes(d) : t.completed);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      {/* En-tête : semaine et jours */}
      <div className="flex items-center gap-2 px-4 pb-2 pt-4">
        <h2 className="text-[22px] font-bold capitalize" style={{ color: 'var(--text-primary)' }}>
          {format(parseISO(days[0]), 'MMMM yyyy', { locale: fr })}
        </h2>
        <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {format(parseISO(days[0]), 'd MMM', { locale: fr })} – {format(parseISO(days[6]), 'd MMM', { locale: fr })}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => shiftWeek(-1)} className="rounded-full p-2 hover:opacity-80" style={{ backgroundColor: 'var(--bg-card)' }} aria-label="Semaine précédente"><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => setSelectedDate(toLocalDateStr())} className="rounded-full px-3 py-1.5 text-sm font-semibold" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}>Aujourd'hui</button>
          <button type="button" onClick={() => shiftWeek(1)} className="rounded-full p-2 hover:opacity-80" style={{ backgroundColor: 'var(--bg-card)' }} aria-label="Semaine suivante"><ChevronRight size={16} /></button>
        </div>
      </div>

      <div className="grid pr-3" style={{ gridTemplateColumns: '52px repeat(7, minmax(0, 1fr))' }}>
        <div />
        {byDay.map(({ date, untimed }) => {
          const isToday = date === today;
          return (
            <div key={date} className="px-1 pb-1">
              <button type="button" onClick={() => setSelectedDate(date)} className="flex w-full items-baseline justify-center gap-1.5 py-1">
                <span className="text-xs capitalize" style={{ color: 'var(--text-secondary)' }}>{format(parseISO(date), 'EEE', { locale: fr })}</span>
                <span className="flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-bold tabular-nums"
                  style={{ backgroundColor: isToday ? accent : 'transparent', color: isToday ? '#fff' : 'var(--text-primary)' }}>
                  {format(parseISO(date), 'd')}
                </span>
              </button>
              {/* Sans heure : journée entière ou à placer */}
              <div className="flex min-h-[8px] flex-col gap-0.5">
                {untimed.slice(0, 3).map(t => (
                  <button key={t.id} type="button" onClick={() => openEditModal(t)}
                    draggable={canMove(t)} onDragStart={e => startTaskDrag(e, t.id)}
                    className="truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-medium"
                    style={{ backgroundColor: `${t.color}30`, color: 'var(--text-primary)', opacity: done(t, date) ? 0.5 : 1 }}>
                    {t.title}
                  </button>
                ))}
                {untimed.length > 3 && <span className="px-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>+{untimed.length - 3}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Grille horaire */}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto pr-3">
        <div className="relative grid" style={{ gridTemplateColumns: '52px repeat(7, minmax(0, 1fr))', height: (END_H - START_H) * HOUR_PX }}>
          <div className="relative">
            {Array.from({ length: END_H - START_H }, (_, i) => (
              <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums" style={{ top: i * HOUR_PX, color: 'var(--text-secondary)' }}>
                {i === 0 ? '' : `${String(START_H + i).padStart(2, '0')}:00`}
              </span>
            ))}
          </div>
          {byDay.map(({ date, timed }) => (
            <div
              key={date}
              className="relative border-l"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundImage: `repeating-linear-gradient(to bottom, var(--border-subtle) 0 1px, transparent 1px ${HOUR_PX}px)`,
                backgroundColor: date === today ? 'rgba(127,127,127,.06)' : undefined,
              }}
              onDoubleClick={e => {
                const m = minuteAt(e, e.currentTarget);
                openCreateModal({ date, startTime: minutesToTime(m) });
              }}
              onDragOver={e => {
                if (!isTaskDrag(e)) return;
                e.preventDefault();
                const m = minuteAt(e, e.currentTarget);
                if (!drop || drop.day !== date || drop.min !== m) setDrop({ day: date, min: m });
              }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}
              onDrop={e => {
                const id = draggedTaskId(e);
                const m = minuteAt(e, e.currentTarget);
                setDrop(null);
                if (!id) return;
                e.preventDefault();
                void rescheduleTask(id, date, minutesToTime(m));
              }}
              title="Double-clic : nouvelle tâche à cette heure"
            >
              {/* Heure actuelle */}
              {date === today && nowMin >= START_H * 60 && (
                <div className="pointer-events-none absolute left-0 right-0 z-[2] h-[2px]" style={{ top: ((nowMin - START_H * 60) / 60) * HOUR_PX, backgroundColor: '#FF3B30' }} />
              )}
              {/* Emplacement de dépôt */}
              {drop?.day === date && (
                <div className="pointer-events-none absolute left-1 right-1 z-[3] rounded-md border-2 border-dashed px-1 text-[11px] font-semibold"
                  style={{ top: ((drop.min - START_H * 60) / 60) * HOUR_PX, height: HOUR_PX / 2, borderColor: accent, color: accent }}>
                  {minutesToTime(drop.min)}
                </div>
              )}
              {(() => { const pos = lanes(timed); return timed.map(t => {
                const lane = pos.get(t.id) ?? { lane: 0, of: 1 };
                const start = timeToMinutes(t.startTime!);
                const top = ((Math.max(start, START_H * 60) - START_H * 60) / 60) * HOUR_PX;
                const h = Math.max(20, (Math.max(t.durationMinutes, 15) / 60) * HOUR_PX - 2);
                const isDone = done(t, date);
                return (
                  <div
                    key={t.id}
                    draggable={canMove(t)}
                    onDragStart={e => startTaskDrag(e, t.id)}
                    onClick={() => openEditModal(t)}
                    className="absolute z-[1] cursor-pointer overflow-hidden rounded-lg px-1.5 py-1"
                    style={{ top, height: h, left: `calc(${(lane.lane / lane.of) * 100}% + 3px)`, width: `calc(${100 / lane.of}% - 5px)`, backgroundColor: `${t.color}38`, borderLeft: `3px solid ${t.color}`, opacity: isDone ? 0.5 : 1 }}
                    title={`${t.startTime} · ${t.title}`}
                  >
                    <div className="flex items-center gap-1">
                      <DynamicIcon name={t.icon} size={12} color={t.color} />
                      <span className={`truncate text-[12px] font-semibold ${isDone ? 'line-through' : ''}`} style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                    </div>
                    {h > 34 && (
                      <span className="block text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                        {t.startTime} – {minutesToTime(start + t.durationMinutes)}
                      </span>
                    )}
                    {h > 50 && (
                      <button type="button" onClick={e => { e.stopPropagation(); void toggleTaskComplete(t.id, date); }}
                        className="mt-0.5 rounded px-1 text-[11px] font-semibold" style={{ color: t.color }}>
                        {isDone ? 'Rouvrir' : 'Terminer'}
                      </button>
                    )}
                  </div>
                );
              }); })()}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
