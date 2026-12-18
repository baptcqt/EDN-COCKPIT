// Fiche d'un événement importé (iCloud, Google…) : court, en français, avec les seules actions utiles.
// L'événement lui-même ne se modifie pas ici (il vient du calendrier d'origine), mais on peut :
// le cocher fait, changer son icône, le masquer de PlannerOS, et pour un train confirmer son TGV Max.
import { useState } from 'react';
import { Check, EyeOff, Palette, TrainFront } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { TaskItem } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { setOverride } from '@/lib/prefs';
import { isTrainEvent, TRAIN_CONFIRM_HOURS } from '@/lib/reminders';
import { SourceBadge, sourceLabel } from '@/components/common/SourceBadge';
import { IconPicker } from '@/components/task/IconPicker';
import { useHaptics } from '@/hooks/useHaptics';

export function ImportedEventPanel({ task, date, onClose }: { task: TaskItem; date: string; onClose: () => void }) {
  const { settings, updateTask, toggleTaskComplete, removeImported } = useAppStore.getState();
  const accent = useAppStore(s => s.settings.accentColor);
  const trainOn = useAppStore(s => !!s.settings.trainConfirmReminderEnabled);
  const { vibrateLight, vibrateSuccess } = useHaptics();
  const [picking, setPicking] = useState(false);
  const done = task.completed;
  const isTrain = trainOn && !!task.startTime && isTrainEvent(task);
  const start = task.startTime ? new Date(`${task.date}T${task.startTime}:00`) : null;
  const opensAt = start ? new Date(start.getTime() - TRAIN_CONFIRM_HOURS * 3_600_000) : null;
  const open = !!opensAt && Date.now() >= opensAt.getTime() && Date.now() < start!.getTime();

  const toggleDone = () => {
    vibrateSuccess();
    setOverride(task.id, { done: !done });
    void toggleTaskComplete(task.id, date);
  };
  const setIcon = (icon: string) => {
    setOverride(task.id, { icon });
    void updateTask(task.id, { icon });
    setPicking(false);
  };
  const hide = () => {
    vibrateLight();
    setOverride(task.id, { hidden: true, title: task.title, date: task.date ?? date, feedId: task.feedId });
    void removeImported([task.id]);
    onClose();
  };
  const confirmTrain = (yes: boolean) => {
    vibrateSuccess();
    setOverride(task.id, { confirmed: yes });
    void updateTask(task.id, { trainConfirmed: yes });
  };
  void settings;

  const btn = 'flex items-center justify-center gap-2 rounded-2xl py-3 text-[14px] font-semibold';
  return (
    <div className="mt-3 space-y-3">
      <p className="flex items-center gap-1.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        <SourceBadge task={task} size={13} /> {sourceLabel(task)} · se modifie dans {sourceLabel(task)}
      </p>

      {task.notes && <p className="whitespace-pre-wrap text-sm" style={{ color: 'var(--text-secondary)' }}>{task.notes}</p>}

      {isTrain && (
        <div className="rounded-2xl p-3.5" style={{ backgroundColor: task.trainConfirmed ? '#30D1581A' : '#FF9F0A1A' }}>
          <p className="flex items-center gap-2 text-[14px] font-semibold" style={{ color: task.trainConfirmed ? '#30D158' : '#FF9F0A' }}>
            <TrainFront size={16} />
            {task.trainConfirmed ? 'TGV Max confirmé' : open ? 'Confirme ton TGV Max' : 'Rappel TGV Max prévu'}
          </p>
          {!task.trainConfirmed && (
            <p className="mt-0.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {open ? 'La confirmation est ouverte jusqu’au départ.' : `Le ${format(opensAt!, "EEEE d MMMM 'à' HH:mm", { locale: fr })}, dès l’ouverture de la confirmation.`}
            </p>
          )}
          <div className="mt-2.5 flex gap-2">
            {!task.trainConfirmed && open && (
              <button type="button" onClick={() => window.open('https://www.sncf-connect.com/', '_blank', 'noopener')}
                className="flex-1 rounded-xl py-2 text-[13px] font-semibold text-white" style={{ backgroundColor: '#FF9F0A' }}>Ouvrir SNCF Connect</button>
            )}
            <button type="button" onClick={() => confirmTrain(!task.trainConfirmed)}
              className="flex-1 rounded-xl py-2 text-[13px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
              {task.trainConfirmed ? 'Annuler' : 'C’est confirmé'}
            </button>
          </div>
        </div>
      )}

      <button type="button" onClick={toggleDone} className={`${btn} w-full text-white`} style={{ backgroundColor: done ? 'var(--bg-secondary)' : accent, color: done ? 'var(--text-primary)' : '#FFFFFF' }}>
        <Check size={17} strokeWidth={3} /> {done ? 'Pas encore fait' : 'C’est fait'}
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setPicking(v => !v)} className={btn} style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
          <Palette size={16} /> Icône
        </button>
        <button type="button" onClick={hide} className={btn} style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
          <EyeOff size={16} /> Masquer
        </button>
      </div>
      {picking && <IconPicker selectedIcon={task.icon} accentColor={accent} onSelect={setIcon} />}
      <p className="text-center text-[11px]" style={{ color: 'var(--text-secondary)' }}>
        Un événement masqué se retrouve dans Paramètres › Calendriers.
      </p>
    </div>
  );
}
