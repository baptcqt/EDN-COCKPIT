// Une catégorie (projet) dans la boîte de réception : ses tâches à planifier, celles déjà
// planifiées (avec leur date), un champ pour en ajouter plusieurs d'affilée, et un petit bilan.
import { useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, CornerDownLeft } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { TaskCategory, TaskItem } from '@/types';
import { DynamicIcon } from '@/components/common/DynamicIcon';

const COLLAPSED_KEY = 'planneros:inbox:collapsed';
function readCollapsed(): string[] {
  try { return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]') as string[]; } catch { return []; }
}

export function ProjectSection({ cat, unplanned, planned, doneCount, row, onAdd, onOpen, disabled }: {
  cat: TaskCategory;
  /** Tâches de la catégorie sans date */
  unplanned: TaskItem[];
  /** Tâches à venir déjà planifiées (non récurrentes, pas faites) */
  planned: TaskItem[];
  doneCount: number;
  row: (t: TaskItem) => ReactNode;
  onAdd: (title: string) => void;
  onOpen: (t: TaskItem) => void;
  disabled?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(() => readCollapsed().includes(cat.id));
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    const list = readCollapsed().filter(id => id !== cat.id);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next ? [...list, cat.id] : list));
  };
  const add = () => {
    const t = draft.trim();
    if (!t) return;
    onAdd(t);
    setDraft('');
    inputRef.current?.focus(); // on enchaîne la suivante
  };
  const total = unplanned.length + planned.length + doneCount;
  const summary = [
    unplanned.length ? `${unplanned.length} à planifier` : null,
    planned.length ? `${planned.length} planifiée${planned.length > 1 ? 's' : ''}` : null,
    doneCount ? `${doneCount} faite${doneCount > 1 ? 's' : ''}` : null,
  ].filter(Boolean).join(' · ') || 'Aucune tâche';
  const next = planned[0];

  return (
    <section className="rounded-3xl p-3" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
      <button type="button" onClick={toggle} className="flex w-full items-center gap-3 text-left" aria-expanded={!collapsed}>
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: `${cat.color}2E` }}>
          <DynamicIcon name={cat.icon} size={19} color={cat.color} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-bold" style={{ color: 'var(--text-primary)' }}>{cat.name}</span>
          <span className="block truncate text-xs" style={{ color: 'var(--text-secondary)' }}>{summary}</span>
        </span>
        <ChevronDown size={18} className="flex-shrink-0 transition-transform" style={{ color: 'var(--text-secondary)', transform: collapsed ? 'rotate(-90deg)' : 'none' }} />
      </button>
      {/* Avancement : faites / total */}
      {total > 0 && (
        <div className="mt-2.5 h-1 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <div className="h-full rounded-full" style={{ width: `${Math.round((doneCount / total) * 100)}%`, backgroundColor: cat.color }} />
        </div>
      )}

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="space-y-2 pt-3">
              {unplanned.map(row)}

              {/* Ajout rapide : Entrée ajoute la tâche et garde le champ ouvert pour la suivante */}
              {!disabled && (
                <div className="flex items-center gap-2 rounded-2xl px-3 py-1.5" style={{ border: '1px dashed var(--border-subtle)' }}>
                  <input ref={inputRef} value={draft} onChange={e => setDraft(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') add(); }}
                    enterKeyHint="next"
                    placeholder={`Ajouter à « ${cat.name} »…`} aria-label={`Ajouter une tâche à ${cat.name}`}
                    className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none" style={{ color: 'var(--text-primary)' }} />
                  {draft.trim() && (
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={add} aria-label="Ajouter"
                      className="flex h-8 w-8 items-center justify-center rounded-full" style={{ backgroundColor: cat.color }}>
                      <CornerDownLeft size={15} color="#FFFFFF" strokeWidth={2.5} />
                    </button>
                  )}
                </div>
              )}
              {planned.length > 0 && (
                <div className="space-y-1 pt-1">
                  <p className="px-1 text-[11px] font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Planifiées{next ? ` · prochaine ${format(parseISO(next.date!), 'EEE d MMM', { locale: fr })}` : ''}
                  </p>
                  {planned.map(t => (
                    <button key={t.id} type="button" onClick={() => onOpen(t)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                      <DynamicIcon name={t.icon} size={15} color={t.color} />
                      <span className="min-w-0 flex-1 truncate text-sm" style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                      <span className="flex-shrink-0 text-xs tabular-nums first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>
                        {format(parseISO(t.date!), 'EEE d MMM', { locale: fr })}{t.startTime && !t.isAllDay ? ` · ${t.startTime}` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
