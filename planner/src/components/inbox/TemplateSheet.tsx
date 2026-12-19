// Fiche d'un modèle de tâche : le modifier (titre, catégorie, durée, étapes), voir ses statistiques
// (fois faite, temps en mode Focus, régularité), le supprimer.
import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Plus, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { TaskTemplate } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { formatDuration, generateId } from '@/lib/dateUtils';
import { templateStats } from '@/lib/templates';
import { DynamicIcon } from '@/components/common/DynamicIcon';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { CategoryPicker } from '@/components/task/CategoryPicker';
import { ExactDuration } from '@/components/common/ExactDuration';
import { IconPicker } from '@/components/task/IconPicker';
import { PALETTE } from '@/lib/palette';

const DURATIONS = [15, 30, 45, 60, 90, 120];

export function TemplateSheet({ template, onClose, onPlan }: {
  template: TaskTemplate | null;
  onClose: () => void;
  onPlan: (tpl: TaskTemplate) => void;
}) {
  const { settings, updateSettings, tasks } = useAppStore(useShallow(s => ({ settings: s.settings, updateSettings: s.updateSettings, tasks: s.tasks })));
  const [t, setT] = useState<TaskTemplate | null>(template);
  const [step, setStep] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [iconsOpen, setIconsOpen] = useState(false);
  useEffect(() => { setT(template); setConfirm(false); setStep(''); setIconsOpen(false); }, [template]);

  const templates = settings.templates ?? [];
  const save = (next: TaskTemplate | null = t) => {
    if (!next || !next.title.trim()) return;
    void updateSettings({ templates: templates.map(x => (x.id === next.id ? { ...next, title: next.title.trim() } : x)) });
  };
  const close = () => { save(); onClose(); };
  if (!t) return <BottomSheet open={false} onClose={onClose}><div /></BottomSheet>;

  const stats = templateStats(t, tasks);
  const max = Math.max(1, ...stats.perWeek);
  const accent = t.color;
  const addStep = () => {
    const v = step.trim();
    if (!v) return;
    setT({ ...t, subtasks: [...t.subtasks, v] });
    setStep('');
  };

  return (
    <BottomSheet open={!!template} onClose={close} header={
      <div className="flex items-center gap-3 px-5 pb-2">
        <button type="button" onClick={() => setIconsOpen(v => !v)} aria-label="Changer l'icône"
          className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl" style={{ backgroundColor: `${accent}2E` }}>
          <DynamicIcon name={t.icon} size={24} color={accent} />
        </button>
        <input value={t.title} onChange={e => setT({ ...t, title: e.target.value })} aria-label="Titre du modèle"
          className="min-w-0 flex-1 bg-transparent text-[22px] font-bold outline-none" style={{ color: 'var(--text-primary)' }} />
      </div>
    }>
      <div className="space-y-5 px-5 pb-10 pt-1">
        {/* Couleur et icône du modèle */}
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>Couleur et icône</h4>
          <div className="flex flex-wrap items-center gap-2">
            {PALETTE.map(col => (
              <button key={col} type="button" onClick={() => setT({ ...t, color: col })} aria-label={`Couleur ${col}`}
                className="h-8 w-8 rounded-full border-2" style={{ backgroundColor: col, borderColor: col === t.color ? '#FFFFFF' : 'transparent' }} />
            ))}
            <button type="button" onClick={() => setIconsOpen(v => !v)} aria-expanded={iconsOpen}
              className="ml-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold"
              style={{ backgroundColor: iconsOpen ? `${accent}33` : 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
              <DynamicIcon name={t.icon} size={15} color={accent} /> Icône
            </button>
          </div>
          {iconsOpen && (
            <div className="mt-3">
              <IconPicker selectedIcon={t.icon} accentColor={accent} onSelect={icon => { setT({ ...t, icon }); setIconsOpen(false); }} />
            </div>
          )}
        </div>

        <button type="button" onClick={() => { save(); onPlan(t); }}
          className="w-full rounded-2xl py-3.5 text-[15px] font-bold text-white" style={{ backgroundColor: accent }}>
          Planifier maintenant
        </button>

        {/* Statistiques */}
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <div className="grid grid-cols-3 gap-2">
            {[
              [String(stats.done), `fois faite${stats.done > 1 ? 's' : ''}`],
              [stats.plannedMinutes ? formatDuration(stats.plannedMinutes) : '—', 'temps prévu'],
              [stats.focusMinutes ? formatDuration(stats.focusMinutes) : '—', 'en mode Focus'],
            ].map(([v, l]) => (
              <div key={l}>
                <div className="text-[20px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{v}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{l}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex h-14 items-end gap-2">
            {stats.perWeek.map((n, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div className="w-full rounded-md" style={{ height: `${Math.max(4, (n / max) * 40)}px`, backgroundColor: n ? accent : 'var(--border-subtle)' }} />
                <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>{i === 3 ? 'cette sem.' : `S-${3 - i}`}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {stats.lastDone ? `Dernière fois : ${format(parseISO(stats.lastDone), 'EEEE d MMMM', { locale: fr })}` : 'Pas encore faite depuis ce modèle.'}
          </p>
        </div>

        <CategoryPicker
          categories={settings.categories ?? []}
          selected={t.categoryId}
          accent={accent}
          onSelect={cat => setT(cat ? { ...t, categoryId: cat.id, color: cat.color, icon: cat.icon } : { ...t, categoryId: undefined })}
          onCreate={(name, color) => {
            const cat = { id: `c-${generateId()}`, name, color, icon: t.icon };
            void updateSettings({ categories: [...(settings.categories ?? []), cat] });
            setT({ ...t, categoryId: cat.id, color });
          }}
        />

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>Durée</h4>
          <div className="grid grid-cols-6 gap-1.5">
            {DURATIONS.map(m => (
              <button key={m} type="button" onClick={() => setT({ ...t, durationMinutes: m })}
                className="rounded-xl py-2.5 text-xs font-semibold"
                style={{ backgroundColor: t.durationMinutes === m ? accent : 'var(--bg-secondary)', color: t.durationMinutes === m ? '#FFFFFF' : 'var(--text-primary)' }}>
                {formatDuration(m)}
              </button>
            ))}
          </div>
          <ExactDuration minutes={t.durationMinutes} accent={accent} onChange={m => setT({ ...t, durationMinutes: m })} />
        </div>

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase" style={{ color: 'var(--text-secondary)' }}>Étapes</h4>
          <div className="space-y-1.5">
            {t.subtasks.map((st, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={st} onChange={e => setT({ ...t, subtasks: t.subtasks.map((x, j) => (j === i ? e.target.value : x)) })}
                  aria-label={`Étape ${i + 1}`}
                  className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                <button type="button" onClick={() => setT({ ...t, subtasks: t.subtasks.filter((_, j) => j !== i) })} aria-label="Retirer l'étape"
                  className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                  <X size={15} style={{ color: 'var(--text-secondary)' }} />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <input value={step} onChange={e => setStep(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addStep(); }}
                placeholder="Ajouter une étape…" aria-label="Nouvelle étape"
                className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              <button type="button" onClick={addStep} aria-label="Ajouter l'étape"
                className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: `${accent}33` }}>
                <Plus size={16} style={{ color: accent }} />
              </button>
            </div>
          </div>
        </div>

        {confirm ? (
          <div className="flex items-center gap-2 rounded-2xl p-2" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <span className="flex-1 px-1 text-xs" style={{ color: 'var(--text-secondary)' }}>Supprimer ce modèle ? Les tâches déjà planifiées restent.</span>
            <button type="button" onClick={() => setConfirm(false)} className="rounded-xl px-3 py-2 text-sm font-semibold"
              style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}>Annuler</button>
            <button type="button" onClick={() => { void updateSettings({ templates: templates.filter(x => x.id !== t.id) }); onClose(); }}
              className="rounded-xl px-3 py-2 text-sm font-bold text-white" style={{ backgroundColor: '#E5484D' }}>Supprimer</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold"
            style={{ backgroundColor: 'var(--bg-secondary)', color: '#F27979' }}>
            <Trash2 size={16} /> Supprimer le modèle
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
