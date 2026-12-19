// Planning d'entraînement : jours de la semaine et type de séance de chaque jour.
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { SPORT_TYPES, sportMeta, type SportType } from '@/sport/icons';
import { toLocalDateStr } from '@/lib/dateUtils';
import { useHaptics } from '@/hooks/useHaptics';
import { BottomSheet } from './BottomSheet';

// Ordre d'affichage lundi → dimanche (valeurs getDay())
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const LETTERS: Record<number, string> = { 1: 'L', 2: 'M', 3: 'M', 4: 'J', 5: 'V', 6: 'S', 0: 'D' };
const NAMES: Record<number, string> = { 1: 'Lundi', 2: 'Mardi', 3: 'Mercredi', 4: 'Jeudi', 5: 'Vendredi', 6: 'Samedi', 0: 'Dimanche' };

export function PlanSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { accent, code } = useAppStore(useShallow(s => ({ accent: s.settings.accentColor, code: s.settings.syncCode })));
  const { plan, updatePlan } = useSportStore(useShallow(s => ({ plan: s.plan, updatePlan: s.updatePlan })));
  const { vibrateLight } = useHaptics();
  const [editing, setEditing] = useState<number | null>(null);

  const toggleDay = (d: number) => {
    vibrateLight();
    const days = { ...plan.days };
    const wasEmpty = !Object.keys(days).length;
    if (days[d]) delete days[d];
    else days[d] = Object.values(days)[0] ?? 'street';
    updatePlan({ days, ...(wasEmpty ? { since: toLocalDateStr() } : {}) }, code);
  };

  const setType = (d: number, t: SportType) => {
    vibrateLight();
    updatePlan({ days: { ...plan.days, [d]: t } }, code);
    setEditing(null);
  };

  const selected = WEEK.filter(d => plan.days[d]);

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="px-5 pb-10">
        <h2 className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>Planning d'entraînement</h2>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>Choisis les jours où tu veux t'entraîner.</p>

        <div className="mt-4 flex justify-between">
          {WEEK.map(d => {
            const on = !!plan.days[d];
            return (
              <button key={d} type="button" onClick={() => toggleDay(d)} aria-pressed={on} aria-label={NAMES[d]}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[15px] font-bold transition-colors"
                style={{ backgroundColor: on ? accent : 'var(--bg-secondary)', color: on ? '#FFFFFF' : 'var(--text-primary)' }}>
                {LETTERS[d]}
              </button>
            );
          })}
        </div>

        {selected.length > 0 && (
          <div className="mt-6 space-y-2">
            <h3 className="px-1 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Type de séance</h3>
            {selected.map(d => {
              const meta = sportMeta(plan.days[d]);
              return (
                <div key={d} className="rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  <button type="button" onClick={() => setEditing(editing === d ? null : d)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className="flex-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{NAMES[d]}</span>
                    <meta.Icon size={18} color={accent} />
                    <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{meta.label}</span>
                  </button>
                  {editing === d && (
                    <div className="grid grid-cols-5 gap-1.5 px-3 pb-3">
                      {SPORT_TYPES.map(t => (
                        <button key={t.id} type="button" onClick={() => setType(d, t.id)}
                          className="flex flex-col items-center gap-1 rounded-xl py-2"
                          style={{ backgroundColor: plan.days[d] === t.id ? `${accent}33` : 'var(--bg-card)' }}>
                          <t.Icon size={20} color={plan.days[d] === t.id ? accent : 'var(--text-primary)'} />
                          <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>{t.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
