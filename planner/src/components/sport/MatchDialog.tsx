// Question posée quand une séance est faite un jour non prévu
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useAppStore } from '@/store/useAppStore';
import { workoutDate } from '@/sport/hevy';
import type { MatchQuestion } from '@/sport/plan';
import { Puzzle } from 'lucide-react';
import { mondayOf } from '@/sport/plan';
import { toLocalDateStr } from '@/lib/dateUtils';
import { BottomSheet } from './BottomSheet';

const mondayStr = () => toLocalDateStr(mondayOf(new Date()));

const day = (d: string) => format(parseISO(d), 'EEEE d MMMM', { locale: fr });

export function MatchDialog({ question, onAnswer }: { question: MatchQuestion | null; onAnswer: (yes: boolean) => void }) {
  const accent = useAppStore(s => s.settings.accentColor);
  return (
    <BottomSheet open={!!question} onClose={() => onAnswer(false)} size="compact" z={60}>
      {question && (
        <div className="px-5 pb-8">
          {question.bonus ? (
            <>
              <p className="flex items-center gap-2 text-[19px] font-bold" style={{ color: 'var(--text-primary)' }}>
                <Puzzle size={22} color="#FF9F0A" fill="#FF9F0A" /> Pièce joker ?
              </p>
              <p className="mt-2 text-[16px] leading-snug" style={{ color: 'var(--text-primary)' }}>
                Tu as <b>{question.pieces?.count}/{question.pieces?.total} pièces</b> {question.week && question.week === mondayStr() ? 'cette semaine' : 'la semaine dernière'},
                mais tu as fait <b>« {question.workout.title} »</b> le {day(workoutDate(question.workout))} en plus.
                L'utiliser comme pièce joker pour la séance du {day(question.target)} ?
              </p>
            </>
          ) : (
            <p className="text-[17px] leading-snug" style={{ color: 'var(--text-primary)' }}>
              La séance <b>« {question.workout.title} »</b> du {day(workoutDate(question.workout))} correspond-elle
              à la séance {question.missed ? 'manquée' : 'prévue'} du <b>{day(question.target)}</b> ?
            </p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onAnswer(false)} className="rounded-2xl py-3.5 text-[15px] font-semibold"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Non</button>
            <button type="button" onClick={() => onAnswer(true)} className="rounded-2xl py-3.5 text-[15px] font-semibold text-white"
              style={{ backgroundColor: question.bonus ? '#FF9F0A' : accent }}>{question.bonus ? 'Oui, pièce joker' : 'Oui'}</button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
