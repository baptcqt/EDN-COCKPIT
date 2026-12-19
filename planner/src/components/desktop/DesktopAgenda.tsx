// Version bureau : Agenda en grand écran = Boîte à gauche + vue Jour (timeline PlannerOS) ou Semaine.
// Touches J / S pour changer de vue (hors saisie et hors fenêtre ouverte).
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { AgendaScreen } from '@/components/agenda/AgendaScreen';
import { escapeOpen } from '@/hooks/useEscape';
import { InboxPanel } from './InboxPanel';
import { WeekView } from './WeekView';

type View = 'day' | 'week';
const KEY = 'planneros.bureau.vueAgenda';

function readView(): View {
  try { return localStorage.getItem(KEY) === 'week' ? 'week' : 'day'; } catch { return 'day'; }
}

export function DesktopAgenda() {
  const [view, setView] = useState<View>(readView);
  const accent = useAppStore(s => s.settings.accentColor);

  useEffect(() => {
    try { localStorage.setItem(KEY, view); } catch { /* stockage indisponible : la vue reste celle de la session */ }
  }, [view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || escapeOpen()) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      if (k === 'j') setView('day');
      else if (k === 's') setView('week');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex h-full">
      <InboxPanel />
      <div className="ck-tile relative m-3 flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-shrink-0 justify-center pt-2">
          <div className="inline-flex rounded-full p-0.5" style={{ backgroundColor: 'var(--bg-card)' }} role="tablist" aria-label="Vue de l'agenda">
            {([['day', 'Jour', 'J'], ['week', 'Semaine', 'S']] as const).map(([v, label, key]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className="rounded-full px-4 py-1 text-sm font-semibold"
                style={{ backgroundColor: view === v ? accent : 'transparent', color: view === v ? '#fff' : 'var(--text-secondary)' }}
                title={`${label} (${key})`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1">{view === 'week' ? <WeekView /> : <AgendaScreen />}</div>
      </div>
    </div>
  );
}
