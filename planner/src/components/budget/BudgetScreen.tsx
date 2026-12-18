// Onglet Budget : 3 vues qu'on fait glisser (Budget · Comptes · Transactions), le mois avec ‹ ›.
// Tout le détail s'ouvre au toucher (feuilles « poupées russes », voir BudgetSheets).
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, ListOrdered, Wallet } from 'lucide-react';
import { addMonths, format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { useBudgetData } from '@/budget/useBudgetData';
import { useHaptics } from '@/hooks/useHaptics';
import { useWide } from '@/hooks/useWide';
import { escapeOpen } from '@/hooks/useEscape';
import { PlanWizard } from './PlanWizard';
import { SwipePages } from './SwipePages';
import { BudgetView } from './BudgetView';
import { AccountsView } from './AccountsView';
import { TransactionsView } from './TransactionsView';
import { BudgetSheets } from './BudgetSheets';
import { BottomSheet } from '@/components/sport/BottomSheet';

const VIEWS = [
  { id: 'budget', label: 'Budget', Icon: CircleDollarSign },
  { id: 'accounts', label: 'Comptes', Icon: Wallet },
  { id: 'tx', label: 'Transactions', Icon: ListOrdered },
] as const;
const VIEW_KEY = 'planneros:budget-view';

export function BudgetScreen() {
  const { accent, syncCode } = useAppStore(useShallow(s => ({ accent: s.settings.accentColor, syncCode: s.settings.syncCode })));
  const { sync, dirty } = useBudgetStore(useShallow(s => ({ sync: s.sync, dirty: s.dirty })));
  const { vibrateLight } = useHaptics();
  const thisMonth = format(new Date(), 'yyyy-MM');
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState(() => { try { return Math.min(2, Math.max(0, Number(localStorage.getItem(VIEW_KEY) ?? 0))); } catch { return 0; } });
  const [wizard, setWizard] = useState<number | null>(null);
  // Version bureau : les trois vues côte à côte quand la fenêtre est large
  const wide = useWide(1000);
  const data = useBudgetData(month);

  // Synchro automatique : à l'ouverture, puis peu après chaque modification
  useEffect(() => { if (syncCode) void sync(syncCode); }, [syncCode, sync]);
  useEffect(() => {
    if (!syncCode || dirty.length === 0) return;
    const t = setTimeout(() => void sync(syncCode), 1500);
    return () => clearTimeout(t);
  }, [dirty, syncCode, sync]);

  // L'assistant du budget s'ouvre tout seul une fois par mois, tant que le mois n'est pas préparé
  useEffect(() => {
    if (month !== thisMonth || data.plan) return;
    const k = `planneros:budget-wizard:${thisMonth}`;
    try { if (localStorage.getItem(k)) return; } catch { return; }
    // Le repère « déjà proposé » n'est posé qu'à l'ouverture réelle (sinon un effet annulé l'empêchait de s'ouvrir)
    const t = setTimeout(() => { try { localStorage.setItem(k, '1'); } catch { /* */ } setWizard(0); }, 500);
    return () => clearTimeout(t);
  }, [month, thisMonth, data.plan]);

  const go = (i: number) => { vibrateLight(); setView(i); try { localStorage.setItem(VIEW_KEY, String(i)); } catch { /* */ } };
  const shift = (n: number) => { vibrateLight(); setMonth(m => format(addMonths(parseISO(`${m}-01`), n), 'yyyy-MM')); };
  const maxMonth = format(addMonths(new Date(), 1), 'yyyy-MM');
  const canNext = month < maxMonth;
  const [picker, setPicker] = useState(false);
  const [pickYear, setPickYear] = useState(() => Number(thisMonth.slice(0, 4)));

  // Version bureau : ← → changent de mois (pas pendant la saisie ni avec une feuille ouverte)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.ctrlKey || e.metaKey || e.altKey || escapeOpen() || wizard != null || picker) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft') shift(-1); else if (canNext) shift(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <div className="flex h-full flex-col" style={{ backgroundColor: 'var(--bg-app)' }}>
      <div className="flex-shrink-0 px-4 pt-safe pb-2">
        <div className="flex items-center justify-between gap-2">
          {/* Même forme que l'Agenda : petite ligne en couleur d'accent, mois en gros ; toucher le mois = choisir un mois */}
          <div className="flex min-w-0 items-center">
            <button type="button" onClick={() => shift(-1)} className="flex h-11 w-7 flex-shrink-0 items-center justify-center" style={{ color: accent }} aria-label="Mois précédent"><ChevronLeft size={24} strokeWidth={2.5} /></button>
            <div className="min-w-0">
              {month === thisMonth
                ? <span className="block text-[13px] font-semibold" style={{ color: accent }}>Ce mois-ci</span>
                : <button type="button" onClick={() => { vibrateLight(); setMonth(thisMonth); }} className="block text-[13px] font-semibold" style={{ color: accent }}>Revenir à ce mois-ci</button>}
              <button type="button" onClick={() => { vibrateLight(); setPickYear(Number(month.slice(0, 4))); setPicker(true); }} aria-label="Choisir un mois"
                className="flex items-center gap-1 whitespace-nowrap text-[24px] font-bold leading-tight tracking-tight" style={{ color: 'var(--text-primary)' }}>
                <span className="first-letter:uppercase">{format(parseISO(`${month}-01`), 'MMMM', { locale: fr })}</span>
                {month.slice(0, 4) !== thisMonth.slice(0, 4) && <span style={{ color: 'var(--text-secondary)' }}>{month.slice(0, 4)}</span>}
                <ChevronDown size={20} strokeWidth={3} style={{ color: accent }} />
              </button>
            </div>
            <button type="button" onClick={() => canNext && shift(1)} disabled={!canNext} className="flex h-11 w-7 flex-shrink-0 items-center justify-center disabled:opacity-30" style={{ color: accent }} aria-label="Mois suivant"><ChevronRight size={24} strokeWidth={2.5} /></button>
          </div>
          {!wide && <div className="flex flex-shrink-0 items-center gap-1 rounded-full p-1" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            {VIEWS.map(({ id, label, Icon }, i) => (
              <button key={id} type="button" onClick={() => go(i)} aria-label={label} aria-pressed={view === i}
                className="flex h-10 w-11 items-center justify-center rounded-full transition-colors"
                style={{ backgroundColor: view === i ? accent : 'transparent', color: view === i ? '#fff' : 'var(--text-secondary)' }}>
                <Icon size={20} />
              </button>
            ))}
          </div>}
          {wide && <span className="hidden text-[12px] lg:block" style={{ color: 'var(--text-secondary)' }}>← → pour changer de mois</span>}
        </div>
      </div>

      {wide ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3 px-2 pb-4">
          {VIEWS.map(({ id, label, Icon }) => (
            <section key={id} aria-label={label} className="flex min-h-0 flex-col overflow-hidden rounded-3xl" style={{ boxShadow: 'inset 0 0 0 1px var(--border-subtle)' }}>
              <h2 className="flex flex-shrink-0 items-center gap-2 px-5 pb-1 pt-4 text-[13px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
                <Icon size={16} style={{ color: accent }} />{label}
              </h2>
              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [&>*]:!pb-8">
                {id === 'budget' && <BudgetView data={data} month={month} accent={accent} onPlan={(step = 0) => setWizard(step)} />}
                {id === 'accounts' && <AccountsView data={data} accent={accent} />}
                {id === 'tx' && <TransactionsView data={data} month={month} accent={accent} />}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <SwipePages index={view} onChange={go}>
          <BudgetView data={data} month={month} accent={accent} onPlan={(step = 0) => setWizard(step)} />
          <AccountsView data={data} accent={accent} />
          <TransactionsView data={data} month={month} accent={accent} />
        </SwipePages>
      )}

      <BudgetSheets data={data} onPlan={() => setWizard(0)} />
      <BottomSheet open={picker} onClose={() => setPicker(false)} z={80}>
        <div className="px-5 pb-8">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={() => setPickYear(y => y - 1)} className="flex h-10 w-10 items-center justify-center" style={{ color: accent }} aria-label="Année précédente"><ChevronLeft size={22} /></button>
            <span className="text-[20px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{pickYear}</span>
            <button type="button" onClick={() => setPickYear(y => y + 1)} disabled={pickYear >= Number(maxMonth.slice(0, 4))} className="flex h-10 w-10 items-center justify-center disabled:opacity-30" style={{ color: accent }} aria-label="Année suivante"><ChevronRight size={22} /></button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 12 }, (_, i) => `${pickYear}-${String(i + 1).padStart(2, '0')}`).map(m => {
              const on = m === month, off = m > maxMonth;
              return (
                <button key={m} type="button" disabled={off} onClick={() => { vibrateLight(); setMonth(m); setPicker(false); }}
                  className="rounded-xl py-3 text-[15px] font-semibold capitalize disabled:opacity-30"
                  style={{ backgroundColor: on ? accent : 'var(--bg-secondary)', color: on ? '#fff' : 'var(--text-primary)', boxShadow: m === thisMonth && !on ? `inset 0 0 0 2px ${accent}` : 'none' }}>
                  {format(parseISO(`${m}-01`), 'MMM', { locale: fr }).replace('.', '')}
                </button>
              );
            })}
          </div>
        </div>
      </BottomSheet>
      <PlanWizard month={month} open={wizard != null} initialStep={wizard ?? 0} onClose={() => setWizard(null)} />
    </div>
  );
}
