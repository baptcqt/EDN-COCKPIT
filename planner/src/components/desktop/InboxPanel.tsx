// Version bureau : la Boîte de réception en colonne à gauche de l'Agenda.
// On glisse une tâche vers un créneau libre (vue Jour) ou une heure précise (vue Semaine).
import { useState } from 'react';
import { Inbox, Plus, Check, GripVertical } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { formatDuration, toLocalDateStr } from '@/lib/dateUtils';
import { guessColor, guessIcon } from '@/lib/nlp';
import { startTaskDrag, isTaskDrag, draggedTaskId } from './dnd';

export function InboxPanel() {
  const { tasks, settings, addTask, openEditModal, toggleTaskComplete, rescheduleTask } = useAppStore(
    useShallow(s => ({
      tasks: s.tasks, settings: s.settings, addTask: s.addTask, openEditModal: s.openEditModal,
      toggleTaskComplete: s.toggleTaskComplete, rescheduleTask: s.rescheduleTask,
    }))
  );
  const [draft, setDraft] = useState('');
  const [over, setOver] = useState(false);
  const inbox = tasks.filter(t => t.date === null && !t.completed).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const accent = settings.accentColor;

  const add = () => {
    const title = draft.trim();
    if (!title) return;
    setDraft('');
    void addTask({
      title, notes: '', date: null, startTime: null, durationMinutes: 30, isAllDay: false,
      completed: false, completedDates: [], color: settings.smartColorEnabled ? guessColor(title) : accent,
      icon: guessIcon(title), recurrence: 'none', alerts: [0], energyLevel: 1, subtasks: [], source: 'user',
    });
  };

  return (
    <aside
      className="flex h-full w-[300px] flex-shrink-0 flex-col border-r"
      style={{ borderColor: 'var(--border-subtle)', backgroundColor: over ? 'var(--bg-secondary)' : 'var(--bg-app)' }}
      // On peut aussi ramener une tâche planifiée dans la Boîte
      onDragOver={e => { if (isTaskDrag(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        setOver(false);
        const id = draggedTaskId(e);
        const t = id && tasks.find(x => x.id === id);
        if (t && t.date !== null) { e.preventDefault(); void useAppStore.getState().moveTaskToInbox(t.id); }
      }}
    >
      <div className="flex items-center gap-2 px-4 pb-2 pt-4">
        <Inbox size={18} style={{ color: accent }} />
        <h2 className="text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>Boîte</h2>
        <span className="ml-auto text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>{inbox.length}</span>
      </div>
      <form className="px-3 pb-2" onSubmit={e => { e.preventDefault(); add(); }}>
        <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ backgroundColor: 'var(--bg-card)' }}>
          <Plus size={16} style={{ color: 'var(--text-secondary)' }} />
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="Noter une idée…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)', fontSize: 14 }}
            aria-label="Ajouter à la Boîte"
          />
        </div>
      </form>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {inbox.length === 0 && (
          <p className="px-2 py-6 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            Boîte vide. Ce que tu notes ici se glisse ensuite dans l'agenda.
          </p>
        )}
        {inbox.map(t => (
          <div
            key={t.id}
            draggable
            onDragStart={e => startTaskDrag(e, t.id)}
            onClick={() => openEditModal(t)}
            className="group mb-1.5 flex cursor-grab items-center gap-2 rounded-xl px-2 py-2 active:cursor-grabbing"
            style={{ backgroundColor: 'var(--bg-card)', borderLeft: `3px solid ${t.color}` }}
            title="Glisse-moi dans l'agenda"
          >
            <GripVertical size={14} className="flex-shrink-0 opacity-30 group-hover:opacity-70" style={{ color: 'var(--text-secondary)' }} />
            <DynamicIcon name={t.icon} size={16} color={t.color} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{t.title}</p>
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{formatDuration(t.durationMinutes)}</p>
            </div>
            <button
              type="button"
              onClick={e => { e.stopPropagation(); void toggleTaskComplete(t.id, toLocalDateStr()); }}
              className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 opacity-60 hover:opacity-100"
              style={{ borderColor: t.color }}
              aria-label="Terminer"
              title="Terminer"
            >
              <Check size={12} style={{ color: t.color }} className="opacity-0 group-hover:opacity-100" />
            </button>
            <button
              type="button"
              onClick={e => { e.stopPropagation(); void rescheduleTask(t.id, useAppStore.getState().selectedDate, null); }}
              className="hidden rounded-lg px-1.5 py-0.5 text-[11px] font-semibold group-hover:block"
              style={{ color: accent, backgroundColor: 'var(--bg-secondary)' }}
              title="Mettre dans le jour affiché"
            >
              Jour
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
}
