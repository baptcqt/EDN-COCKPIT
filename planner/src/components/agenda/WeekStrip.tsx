// Bandeau 7 jours avec swipe horizontal et indicateurs colorés des tâches
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Puzzle } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { getWeekDays, getTasksForDate, toLocalDateStr } from '@/lib/dateUtils';
import { passesFilter } from '@/lib/categories';
import { format, isToday, parseISO, differenceInCalendarWeeks } from 'date-fns';
import { fr, enUS } from 'date-fns/locale';
import type { DayState } from '@/sport/plan';

/** Variante de l'onglet Sport : même bandeau, mais les ronds montrent les séances */
export interface SportStripProps {
  weekOffset: number;
  onWeekOffsetChange: (offset: number) => void;
  states: Record<string, DayState>;
  /** Jours où une séance est prévue : petite pièce de puzzle dessous, pleine quand la séance est faite */
  planned: Record<string, 'todo' | 'done'>;
  /** Jours où la séance faite n'était pas prévue (ni rattrapage) : rond pâle */
  extra: Record<string, boolean>;
  onPress: () => void;
}

/** Version pâle d'une couleur (séance non prévue), lisible avec un texte foncé */
export const paleOf = (c: string) => `color-mix(in srgb, ${c} 45%, #FFFFFF)`;

const GREY = '#8E8E93';
const hatch = (c: string) => `repeating-linear-gradient(135deg, ${c}66 0 2px, transparent 2px 5px)`;

export function WeekStrip({ sport }: { sport?: SportStripProps } = {}) {
  const { selectedDate, setSelectedDate, tasks, settings } = useAppStore(
    useShallow(state => ({
      selectedDate: state.selectedDate,
      setSelectedDate: state.setSelectedDate,
      tasks: state.tasks,
      settings: state.settings,
    }))
  );

  const [internalOffset, setInternalOffset] = useState(0);
  const weekOffset = sport ? sport.weekOffset : internalOffset;
  const setWeekOffset = (fn: (w: number) => number) =>
    sport ? sport.onWeekOffsetChange(fn(sport.weekOffset)) : setInternalOffset(fn);

  // Synchroniser le bandeau si selectedDate change via le sélecteur mensuel
  useEffect(() => {
    if (sport) return;
    const diff = differenceInCalendarWeeks(parseISO(selectedDate), new Date(), {
      weekStartsOn: settings.firstDayOfWeek === 'monday' ? 1 : 0,
    });
    setInternalOffset(diff);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, settings.firstDayOfWeek]);

  const referenceDate = new Date();
  referenceDate.setDate(referenceDate.getDate() + weekOffset * 7);

  const weekDays = getWeekDays(referenceDate, settings.firstDayOfWeek === 'monday');
  const locale = settings.language === 'en' ? enUS : fr;

  const handleDayPress = (date: Date) => {
    if (sport) sport.onPress();
    else setSelectedDate(toLocalDateStr(date));
  };

  return (
    <motion.div
      className="flex items-center gap-1 px-2 pb-2"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.2}
      onDragEnd={(_, info) => {
        if (info.offset.x < -50) setWeekOffset(w => w + 1);
        else if (info.offset.x > 50) setWeekOffset(w => w - 1);
      }}
    >
      {/* Bouton semaine précédente */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={() => setWeekOffset(w => w - 1)}
        className="flex h-9 w-7 items-center justify-center rounded-full flex-shrink-0"
        aria-label="Semaine précédente"
      >
        <ChevronLeft size={16} style={{ color: 'var(--text-secondary)' }} />
      </motion.button>

      {/* 7 Jours */}
      <div className="flex flex-1 items-center justify-around">
        {weekDays.map((day, idx) => {
          const dateStr = toLocalDateStr(day);
          const isSelected = !sport && dateStr === selectedDate;
          const isTodayDay = isToday(day);
          const dayTasks = sport ? [] : getTasksForDate(tasks, dateStr).filter(t => passesFilter(t, settings.agendaFilter));
          const taskColors = [...new Set(dayTasks.slice(0, 3).map(t => t.color))];
          const state = sport?.states[dateStr] ?? 'none';
          const accent = settings.accentColor;
          const circle = !sport
            ? { backgroundColor: isSelected ? accent : 'transparent' }
            : state === 'done' ? { backgroundColor: sport.extra[dateStr] ? paleOf(accent) : accent }
            : state === 'planned' ? { boxShadow: `inset 0 0 0 2px ${accent}` }
            : state === 'missed' ? { backgroundImage: hatch(accent), boxShadow: `inset 0 0 0 2px ${accent}` }
            : state === 'moved' ? { backgroundImage: hatch(GREY), boxShadow: `inset 0 0 0 1.5px ${GREY}99` }
            : {};
          const filled = isSelected || state === 'done';
          const dayLabel = format(day, 'EEE', { locale }).replace('.', '');
          const dayNum = format(day, 'd');

          return (
            <motion.button
              key={idx}
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => handleDayPress(day)}
              className="flex flex-col items-center gap-1 py-1 min-w-[40px] min-h-[44px]"
            >
              {/* Jour abrégé (lun., mar., etc.) */}
              <span
                className="text-[11px] font-medium"
                style={{
                  color: isSelected || (sport && isTodayDay) ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {dayLabel}.
              </span>

              {/* Numéro du jour dans cercle si sélectionné */}
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full transition-colors"
                style={circle}
              >
                <span
                  className="text-[15px] font-bold leading-none"
                  style={{
                    color: filled
                      ? (sport?.extra[dateStr] && state === 'done' ? '#1C1C1E' : '#FFFFFF')
                      : isTodayDay
                      ? settings.accentColor
                      : 'var(--text-primary)',
                  }}
                >
                  {dayNum}
                </span>
              </div>

              {/* Mini indicateurs de tâches */}
              <div className="flex gap-0.5 h-2 items-center">
                {taskColors.map((color, ci) => (
                  <div
                    key={ci}
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                ))}
                {sport?.planned[dateStr] && <Puzzle size={11} strokeWidth={2.4} color="#FF9F0A"
                  fill={sport.planned[dateStr] === 'done' ? '#FF9F0A' : 'none'}
                  aria-label={sport.planned[dateStr] === 'done' ? 'Pièce gagnée' : 'Séance prévue'} />}
                {taskColors.length === 0 && !sport?.planned[dateStr] && (
                  <div className="h-1.5 w-1.5 rounded-full opacity-0" />
                )}
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Bouton semaine suivante */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={() => setWeekOffset(w => w + 1)}
        className="flex h-9 w-7 items-center justify-center rounded-full flex-shrink-0"
        aria-label="Semaine suivante"
      >
        <ChevronRight size={16} style={{ color: 'var(--text-secondary)' }} />
      </motion.button>
    </motion.div>
  );
}
