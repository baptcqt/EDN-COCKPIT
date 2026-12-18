// « Ça déborde » : on choisit de combien la tâche se rallonge, on voit ce qui se décale
// (aperçu avant d'appliquer), puis Annuler ou Appliquer.
import { useEffect, useState } from 'react';
import { ArrowRight, Lock, TriangleAlert } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useHaptics } from '@/hooks/useHaptics';
import { minutesToTime, timeToMinutes } from '@/lib/dateUtils';
import { planAdvance, planOverflow, useOverflow } from '@/lib/overflow';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { BottomSheet } from '@/components/sport/BottomSheet';

const EXTRAS = [15, 30, 45, 60];

export function OverflowSheet() {
  const { target, close } = useOverflow(useShallow(s => ({ target: s.target, close: s.close })));
  const { tasks, updateTask, detachOccurrence } = useAppStore(useShallow(s => ({ tasks: s.tasks, updateTask: s.updateTask, detachOccurrence: s.detachOccurrence })));
  const { vibrateSuccess } = useHaptics();
  const [extra, setExtra] = useState(15);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (target) setExtra(target.extra); }, [target]);

  const live = target ? tasks.find(t => t.id === target.task.id.split('__')[0]) ?? target.task : null;
  const advance = target?.mode === 'advance';
  const nowMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
  const plan = live && target && live.startTime
    ? (advance ? planAdvance(tasks, target.date, live, nowMin) : planOverflow(tasks, target.date, live, extra))
    : null;

  const apply = async () => {
    if (!live || !target || !plan) return;
    setBusy(true);
    const date = target.date;
    // Une tâche récurrente : seule l'occurrence du jour change
    const change = async (t: typeof live, updates: Parameters<typeof updateTask>[1]) => {
      if (t.recurrence !== 'none') await detachOccurrence(t.id, date, updates);
      else await updateTask(t.id, updates);
    };
    if (advance) {
      // La tâche a réellement duré jusqu'à maintenant
      const real = Math.max(5, nowMin - timeToMinutes(live.startTime!));
      if (real < live.durationMinutes) await change(live, { durationMinutes: real });
    } else await change(live, { durationMinutes: live.durationMinutes + extra });
    for (const m of plan.moves) await change(m.task, { startTime: minutesToTime(m.to) });
    vibrateSuccess();
    setBusy(false);
    close();
  };

  return (
    <BottomSheet open={!!target} onClose={close} z={60} size="compact" header={
      <div className="px-5 pb-2">
        <h2 className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>{advance ? 'Prendre de l\'avance ?' : 'Ça déborde ?'}</h2>
        {live?.startTime && advance && (
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            « {live.title} » est finie. Rapprocher la suite du temps gagné, en gardant tes pauses :
          </p>
        )}
        {live?.startTime && !advance && (
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            « {live.title} » finit à {minutesToTime(timeToMinutes(live.startTime) + live.durationMinutes)}. Rallonger de :
          </p>
        )}
      </div>
    }>
      {live && plan && (
        <div className="space-y-4 px-5 pb-10 pt-1">
          {!advance && <div className="grid grid-cols-4 gap-2">
            {EXTRAS.map(m => (
              <button key={m} type="button" onClick={() => setExtra(m)} aria-pressed={extra === m}
                className="rounded-xl py-3 text-sm font-bold"
                style={{ backgroundColor: extra === m ? live.color : 'var(--bg-secondary)', color: extra === m ? '#FFFFFF' : 'var(--text-primary)' }}>
                +{m} min
              </button>
            ))}
          </div>}

          {/* Aperçu */}
          <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <Row icon={live.icon} color={live.color} title={live.title}
              from={`fin ${minutesToTime(timeToMinutes(live.startTime!) + live.durationMinutes)}`} to={`fin ${minutesToTime(Math.min(plan.newEnd, 24 * 60 - 1))}`} />
            {plan.moves.map(m => (
              <Row key={m.task.id} icon={m.task.icon} color={m.task.color} title={m.task.title} from={minutesToTime(m.from)} to={minutesToTime(m.to)} />
            ))}
            {plan.moves.length === 0 && (
              <p className="px-1 pt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>{advance ? 'Rien ne peut être avancé (tâches fixes ou déjà au plus tôt).' : 'Rien d\'autre ne bouge : le temps libre suffit.'}</p>
            )}
          </div>

          {plan.clashes.length > 0 && (
            <div className="flex gap-2 rounded-2xl p-3 text-xs leading-snug" style={{ backgroundColor: '#F59E0B1F', color: 'var(--text-primary)' }}>
              <TriangleAlert size={16} className="flex-shrink-0" color="#F59E0B" />
              <span>Chevauche {plan.clashes.map(t => `« ${t.title} »`).join(', ')}, à horaire fixe <Lock size={11} className="inline" /> : il ne bouge pas.</span>
            </div>
          )}
          {plan.noRoom.length > 0 && (
            <div className="flex gap-2 rounded-2xl p-3 text-xs leading-snug" style={{ backgroundColor: '#F2797922', color: 'var(--text-primary)' }}>
              <TriangleAlert size={16} className="flex-shrink-0" color="#F27979" />
              <span>Ne tient plus aujourd'hui : {plan.noRoom.map(t => `« ${t.title} »`).join(', ')}. À replanifier.</span>
            </div>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={close} className="flex-1 rounded-2xl py-3.5 text-[15px] font-semibold"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Annuler</button>
            <button type="button" onClick={() => void apply()} disabled={busy} className="flex-1 rounded-2xl py-3.5 text-[15px] font-bold text-white disabled:opacity-50"
              style={{ backgroundColor: live.color }}>Appliquer</button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}

function Row({ icon, color, title, from, to }: { icon: string; color: string; title: string; from: string; to: string }) {
  return (
    <div className="flex items-center gap-2.5 px-1 py-1.5">
      <DynamicIcon name={icon} size={15} color={color} />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</span>
      <span className="flex flex-shrink-0 items-center gap-1 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
        {from} <ArrowRight size={12} /> <strong style={{ color: 'var(--text-primary)' }}>{to}</strong>
      </span>
    </div>
  );
}
