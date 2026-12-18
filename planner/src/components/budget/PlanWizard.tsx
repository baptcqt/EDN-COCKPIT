// Préparer le mois : 4 écrans simples (recettes, fixes, budgets, récap). Le solde est porté par les comptes.
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, Lock, LockOpen, Plus, Sparkles, X } from 'lucide-react';
import { buildLedger, KIND_LABEL, mainChecking, selectAccounts } from '@/budget/accounts';
import { addMonths, format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { selectCategories, selectMovements, selectPlan, selectPreviousPlan, useBudgetStore } from '@/budget/useBudgetStore';
import { monthTotals } from '@/budget/compute';
import type { Account, Category, MonthPlan, PlanLine } from '@/budget/types';
import { iconFor } from '@/budget/icons';
import { euro, parseAmount } from '@/budget/format';
import { generateId, toLocalDateStr } from '@/lib/dateUtils';
import { useHaptics } from '@/hooks/useHaptics';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { AccountEditSheet } from './AccountEditSheet';
import { AccountLogo } from './parts';

type Line = PlanLine & { on: boolean; amountText: string };
interface Draft { start: string; incomes: Line[]; fixed: Line[]; budgets: Record<string, string>; strict: string[] }

const STEPS = ['Comptes et cartes', 'Recettes du mois', 'Dépenses fixes', 'Budget par catégorie', 'Récap'];
const txt = (n?: number) => (n ? String(Math.round(n * 100) / 100).replace('.', ',') : '');
const num = (s: string) => parseAmount(s) ?? 0;
const e0 = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} €`;
const toLine = (l: PlanLine, on = true): Line => ({ ...l, on, amountText: txt(l.amount) });

export function PlanWizard({ month, open, onClose, initialStep = 0 }: { month: string; open: boolean; onClose: () => void; initialStep?: number }) {
  const accent = useAppStore(s => s.settings.accentColor);
  const { items, savePlan, saveAccounts } = useBudgetStore(useShallow(s => ({ items: s.items, savePlan: s.savePlan, saveAccounts: s.saveAccounts })));
  const { vibrateLight, vibrateSuccess } = useHaptics();
  const categories = useMemo(() => selectCategories(items), [items]);
  const movements = useMemo(() => selectMovements(items), [items]);
  const prevMonth = format(addMonths(parseISO(`${month}-01`), -1), 'yyyy-MM');
  const last = useMemo(() => monthTotals(movements, prevMonth), [movements, prevMonth]);
  const avg3 = useMemo(() => {
    const out: Record<string, number> = {};
    for (let i = 1; i <= 3; i++) {
      const t = monthTotals(movements, format(addMonths(parseISO(`${month}-01`), -i), 'yyyy-MM')).byCat;
      for (const [k, v] of Object.entries(t)) out[k] = (out[k] ?? 0) + v / 3;
    }
    return out;
  }, [movements, month]);

  const [step, setStep] = useState(0);
  const [accountEdit, setAccountEdit] = useState<{ open: boolean; edit?: Account }>({ open: false });
  const accounts = useMemo(() => selectAccounts(items).filter(a => !a.hidden), [items]);
  const main = useMemo(() => mainChecking(accounts), [accounts]);
  const ledger = useMemo(() => buildLedger(selectAccounts(items), movements, toLocalDateStr()), [items, movements]);
  const [d, setD] = useState<Draft | null>(null);
  // Ouverture : on repart du plan de ce mois, sinon du dernier plan, sinon du mois dernier
  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    const current = selectPlan(items, month);
    const prev = selectPreviousPlan(items, month);
    const base = current ?? prev;
    // Lignes terminées (date de fin passée) : plus reprises
    const alive = (l: PlanLine) => !l.until || l.until >= month;
    const fixed: Line[] = (base?.fixed ?? []).filter(alive).map(l => toLine({ ...l, id: current ? l.id : generateId() }));
    for (const m of last.fixedMs) {
      if (fixed.some(f => f.categoryId === m.categoryId && (f.title?.toLowerCase() === m.title?.toLowerCase() || Math.abs(f.amount - m.amount) < 1))) continue;
      fixed.push(toLine({ id: generateId(), categoryId: m.categoryId!, title: m.title, amount: m.amount, day: Number(m.date.slice(8, 10)), ...(m.subcategory ? { subcategory: m.subcategory } : {}) }, !base));
    }
    const incomes: Line[] = base
      ? base.incomes.filter(alive).map(l => toLine({ ...l, id: current ? l.id : generateId() }))
      : categories.filter(c => c.kind === 'income' && last.byCat[c.id]).map(c => toLine({ id: generateId(), categoryId: c.id, amount: Math.round(last.byCat[c.id]) }));
    setD({
      // Début du budget : celui déjà choisi pour ce mois, sinon le 1er
      start: current?.startDate?.startsWith(month) ? current.startDate : `${month}-01`,
      incomes, fixed,
      budgets: Object.fromEntries(Object.entries(base?.budgets ?? {}).map(([k, v]) => [k, txt(v)])),
      strict: base?.strict ?? [],
    });
  }, [open, month]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return null;
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  const dim = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const startDay = Number(d.start.slice(8, 10));
  const periodDays = dim - startDay + 1;
  const monthNum = Number(month.slice(5, 7));
  const inThisMonth = (l: Line) => l.on && (!l.month || l.month === monthNum) && (!l.until || l.until >= month);
  const incomeTotal = d.incomes.filter(inThisMonth).reduce((a, l) => a + num(l.amountText), 0);
  const fixedTotal = d.fixed.filter(inThisMonth).reduce((a, l) => a + num(l.amountText), 0);
  // Une catégorie masquée ne compte pas : son budget est affiché en grisé et retiré à la validation
  const hiddenIds = new Set(categories.filter(c => c.hidden).map(c => c.id));
  const variableTotal = Object.entries(d.budgets).reduce((a, [id, v]) => a + (hiddenIds.has(id) ? 0 : num(v)), 0);
  const hiddenWithBudget = categories.filter(c => c.hidden && c.kind === 'expense' && num(d.budgets[c.id] ?? '') > 0);
  const savings = incomeTotal - fixedTotal - variableTotal;
  const missingDay = (ls: Line[]) => ls.some(l => l.on && num(l.amountText) > 0 && !l.day);
  const expenseCats = categories.filter(c => c.kind === 'expense' && !c.hidden);

  const finish = () => {
    // Données d'avant la v2 : on fige d'abord les comptes déduits de l'ancien plan (leur solde vient de lui)
    if (!items['cfg:accounts'] || items['cfg:accounts'].deleted) saveAccounts(selectAccounts(items));
    const current = selectPlan(items, month);
    const lines = (ls: Line[]) => ls.filter(l => l.on && num(l.amountText) > 0).map(({ on: _on, amountText, ...l }) => ({ ...l, amount: num(amountText), title: l.title?.trim() || undefined }));
    const plan: MonthPlan = {
      month,
      // Anciens champs (solde, cartes, découvert) : conservés tels quels, les comptes les remplacent
      startBalance: current?.startBalance ?? 0, cardOutstanding: current?.cardOutstanding ?? {},
      ...(current?.cardNextDebit ? { cardNextDebit: current.cardNextDebit } : {}),
      ...(current?.overdraft != null ? { overdraft: current.overdraft } : {}),
      startDate: d.start,
      incomes: lines(d.incomes), fixed: lines(d.fixed),
      budgets: Object.fromEntries(Object.entries(d.budgets).filter(([k, v]) => num(v) > 0 && !hiddenIds.has(k)).map(([k, v]) => [k, num(v)])),
      strict: d.strict.filter(k => !hiddenIds.has(k)), validatedAt: Date.now(),
    };
    vibrateSuccess();
    savePlan(plan);
    onClose();
  };

  const header = (
    <div className="px-5 pb-3">
      <div className="mb-3 flex gap-1.5">
        {STEPS.map((_, i) => <span key={i} className="h-1 flex-1 rounded-full" style={{ backgroundColor: i <= step ? accent : 'var(--bg-secondary)' }} />)}
      </div>
      <p className="text-[13px] font-semibold first-letter:uppercase" style={{ color: accent }}>{format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: fr })} · {step + 1}/{STEPS.length}</p>
      <h2 className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>{STEPS[step]}</h2>
    </div>
  );

  const canNext = step === 1 ? !missingDay(d.incomes) : step === 2 ? !missingDay(d.fixed) : true;
  return (
    <>
    <AccountEditSheet open={accountEdit.open} edit={accountEdit.edit} onClose={() => setAccountEdit({ open: false })} />
    <BottomSheet open={open} onClose={onClose} header={header} scroll={false} z={85}>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden scroll-touch px-5 pb-4">
        {step === 0 && (
          <div className="mb-4 space-y-2">
            <p className="text-[14px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
              Ajoute tes comptes et cartes avant de prévoir le mois : chaque recette et dépense fixe pourra être rattachée au bon compte.
            </p>
            <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              {accounts.map((a, i) => (
                <button key={a.id} type="button" onClick={() => setAccountEdit({ open: true, edit: a })} className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                  style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none' }}>
                  <AccountLogo account={a} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{a.name}</span>
                    <span className="block truncate text-[12px]" style={{ color: 'var(--text-secondary)' }}>{a.kind === 'card' ? (a.deferred ? 'Carte à débit différé' : 'Carte à débit immédiat') : KIND_LABEL[a.kind]}</span>
                  </span>
                  <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euro(ledger.balance(a.id))}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setAccountEdit({ open: true })} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-[15px] font-semibold" style={{ backgroundColor: `${accent}1F`, color: accent }}>
              <Plus size={18} /> Ajouter un compte ou une carte
            </button>
            <p className="px-1 text-[12px] leading-snug" style={{ color: 'var(--text-secondary)' }}>Le solde se corrige ensuite dans Comptes › Ajuster le solde (à une date précise si besoin).</p>
          </div>
        )}
        {step === 0 && (
          <div className="mb-4 rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>Début du budget</p>
            <div className="mt-2 flex flex-wrap gap-1.5 whitespace-nowrap">
              <span className="contents">
                {[`${month}-01`, ...(month === toLocalDateStr().slice(0, 7) && toLocalDateStr() !== `${month}-01` ? [toLocalDateStr()] : [])].map(v => (
                  <button key={v} type="button" onClick={() => set({ start: v })} className="rounded-full px-3 py-1.5 text-[13px] font-semibold"
                    style={{ backgroundColor: d.start === v ? accent : 'var(--bg-card)', color: d.start === v ? '#fff' : 'var(--text-primary)' }}>
                    {v.endsWith('-01') ? 'Le 1er' : `Aujourd'hui (${Number(v.slice(8, 10))})`}
                  </button>
                ))}
                <label className="relative rounded-full px-3 py-1.5 text-[13px] font-semibold tabular-nums" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}>
                  Autre date : {format(parseISO(d.start), 'd MMM', { locale: fr })}
                  <input type="date" value={d.start} min={`${month}-01`} max={`${month}-${String(dim).padStart(2, '0')}`} aria-label="Date de début du budget"
                    onChange={e => e.target.value.startsWith(month) && set({ start: e.target.value })} className="absolute inset-0 opacity-0" />
                </label>
              </span>
            </div>
            <p className="mt-2 text-[13px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
              Le budget couvre du {startDay} au {dim} ({periodDays} jours) : l'enveloppe entière sert sur cette période, sans prorata.
              {startDay > 1 ? ' Les dépenses, recettes et fixes datées avant ne comptent pas (elles sont déjà dans le solde de tes comptes).' : ''}
            </p>
          </div>
        )}
        {step === 1 && (
          <Lines lines={d.incomes} onChange={incomes => set({ incomes })} categories={categories.filter(c => c.kind === 'income')} accounts={accounts.filter(a => a.kind !== 'card')} defaultAccount={main?.id ?? null}
            last={last.byCat} accent={accent} addLabel="Ajouter une recette" dayLabel="Arrive" month={month} />
        )}
        {step === 2 && (
          <Lines lines={d.fixed} onChange={fixed => set({ fixed })} categories={categories.filter(c => c.kind === 'expense')} accounts={accounts} defaultAccount={main?.id ?? null}
            accent={accent} addLabel="Ajouter une dépense fixe" dayLabel="Prélevée" checkable annual month={month} />
        )}
        {step === 3 && (
          <div className="space-y-3">
            <div className="sticky top-0 z-10 -mx-5 px-5 pb-2 pt-1" style={{ backgroundColor: 'var(--bg-card)' }}>
              <div className="flex items-baseline justify-between rounded-2xl px-4 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Reste pour l'épargne{startDay > 1 ? ` (du ${startDay} au ${dim})` : ''}</span>
                <span className="text-[19px] font-bold tabular-nums" style={{ color: savings < 0 ? '#FF453A' : '#30D158' }}>{euro(savings)}</span>
              </div>
              <button type="button" onClick={() => { vibrateLight(); set({ budgets: Object.fromEntries(expenseCats.map(c => [c.id, d.budgets[c.id] || txt(Math.round((avg3[c.id] ?? 0) / 10) * 10)])) }); }}
                className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: accent }}>
                <Sparkles size={14} /> Remplir les cases vides avec la moyenne sur 3 mois
              </button>
            </div>
            {expenseCats.map(c => {
              const Icon = iconFor(c.icon);
              const strict = d.strict.includes(c.id);
              return (
                <div key={c.id} className="flex items-center gap-3">
                  <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${c.color}26` }}><Icon size={19} color={c.color} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium" style={{ color: 'var(--text-primary)' }}>{c.name}</p>
                    <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Dernier {e0(last.byCat[c.id] ?? 0)} · moy. 3 mois {e0(avg3[c.id] ?? 0)}
                    </p>
                  </div>
                  <button type="button" onClick={() => set({ strict: strict ? d.strict.filter(x => x !== c.id) : [...d.strict, c.id] })}
                    aria-label={strict ? 'Plafond strict' : 'Pas de plafond strict'} className="p-1.5" style={{ color: strict ? '#FF9F0A' : 'var(--text-secondary)', opacity: strict ? 1 : 0.5 }}>
                    {strict ? <Lock size={17} /> : <LockOpen size={17} />}
                  </button>
                  <input value={d.budgets[c.id] ?? ''} onChange={e => set({ budgets: { ...d.budgets, [c.id]: e.target.value.replace(/[^\d,.]/g, '') } })}
                    inputMode="decimal" placeholder="0" aria-label={`Budget ${c.name}`}
                    className="w-20 rounded-xl px-2.5 py-2 text-right text-[15px] font-semibold tabular-nums outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
              );
            })}
            {hiddenWithBudget.map(c => (
              <div key={c.id} className="flex items-center gap-3 opacity-50">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${c.color}26` }}>{(() => { const Icon = iconFor(c.icon); return <Icon size={19} color={c.color} />; })()}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium line-through" style={{ color: 'var(--text-primary)' }}>{c.name}</p>
                  <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>Masquée · {e0(num(d.budgets[c.id]))} non comptés, retirés à la validation</p>
                </div>
              </div>
            ))}
            <p className="pt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>Le cadenas met un plafond strict : alerte dès 80 % du budget.</p>
          </div>
        )}
        {step === 4 && (
          <div className="space-y-4">
            <div className="rounded-2xl p-4 text-center" style={{ backgroundColor: `${accent}1F` }}>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Ton budget par jour</p>
              <p className="text-[40px] font-bold tabular-nums" style={{ color: accent }}>{euro(variableTotal / periodDays)}</p>
              <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>{euro(variableTotal)} du {startDay} au {dim} ({periodDays} jours)</p>
            </div>
            {main && <p className="px-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>Solde actuel de {main.name} : <b className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{euro(ledger.balance(main.id))}</b> (il vient de tes comptes, pas du plan).</p>}
            <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              <Recap label="Recettes prévues" value={incomeTotal} color="#30D158" first />
              <Recap label="− Dépenses fixes" value={-fixedTotal} />
              <Recap label="− Budget variable" value={-variableTotal} />
              <Recap label="= Épargne prévue" value={savings} bold color={savings < 0 ? '#FF453A' : '#30D158'} />
            </div>
            {savings < 0 && <p className="text-sm" style={{ color: '#FF453A' }}>Tes dépenses prévues dépassent tes recettes de {euro(-savings)}. Baisse un budget ou valide quand même.</p>}
          </div>
        )}
      </div>
      <div className="flex flex-shrink-0 gap-2 px-5 pb-safe pt-2" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 16px)' }}>
        {step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)} className="flex items-center justify-center rounded-2xl px-4" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} aria-label="Retour">
            <ChevronLeft size={22} />
          </button>
        )}
        <button type="button" disabled={!canNext} onClick={() => { vibrateLight(); if (step < STEPS.length - 1) setStep(step + 1); else finish(); }}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-bold text-white disabled:opacity-40" style={{ backgroundColor: accent }}>
          {step < STEPS.length - 1 ? 'Suivant' : <><Check size={20} strokeWidth={3} /> Valider le plan</>}
        </button>
      </div>
    </BottomSheet>
    </>
  );
}

function Recap({ label, value, color, bold, first }: { label: string; value: number; color?: string; bold?: boolean; first?: boolean }) {
  return (
    <div className="flex items-baseline justify-between px-4 py-3" style={{ borderTop: first ? 'none' : '1px solid var(--border-subtle)' }}>
      <span className={`text-[15px] ${bold ? 'font-bold' : ''}`} style={{ color: 'var(--text-primary)' }}>{label}</span>
      <span className={`text-[16px] tabular-nums ${bold ? 'font-bold' : 'font-semibold'}`} style={{ color: color ?? 'var(--text-primary)' }}>{euro(value)}</span>
    </div>
  );
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function Lines({ lines, onChange, categories, last, accent, addLabel, dayLabel, checkable, annual, accounts = [], defaultAccount = null, month }: {
  month: string; lines: Line[]; onChange: (l: Line[]) => void; categories: Category[]; last?: Record<string, number>; accent: string; addLabel: string; dayLabel: string; checkable?: boolean; annual?: boolean;
  /** Comptes proposés (« sur … ») ; le choix n'apparaît que s'il y en a plusieurs */
  accounts?: Account[]; defaultAccount?: string | null;
}) {
  const [openPicker, setOpenPicker] = useState<{ id: string; what: 'cat' | 'day' } | null>(null);
  const upd = (id: string, p: Partial<Line>) => onChange(lines.map(l => (l.id === id ? { ...l, ...p } : l)));
  return (
    <div className="space-y-3">
      {lines.length === 0 && <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Rien pour l'instant.</p>}
      {lines.map(l => {
        const c = categories.find(k => k.id === l.categoryId) ?? categories[0];
        const Icon = iconFor(c?.icon);
        return (
          <div key={l.id} className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-secondary)', opacity: checkable && !l.on ? 0.5 : 1 }}>
            <div className="flex items-center gap-2.5">
              {checkable && (
                <button type="button" onClick={() => upd(l.id, { on: !l.on })} aria-label={l.on ? 'Retirer' : 'Garder'}
                  className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: l.on ? accent : 'transparent', border: l.on ? 'none' : '2px solid var(--text-secondary)' }}>
                  {l.on && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
                </button>
              )}
              <button type="button" onClick={() => setOpenPicker(openPicker?.id === l.id && openPicker.what === 'cat' ? null : { id: l.id, what: 'cat' })}
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${c?.color}26` }} aria-label={`Catégorie : ${c?.name}`}>
                <Icon size={18} color={c?.color} />
              </button>
              <input value={l.title ?? ''} onChange={e => upd(l.id, { title: e.target.value })} placeholder={c?.name}
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" style={{ color: 'var(--text-primary)' }} />
              <input value={l.amountText} onChange={e => upd(l.id, { amountText: e.target.value.replace(/[^\d,.]/g, '') })} inputMode="decimal" placeholder="0" aria-label="Montant"
                className="w-20 rounded-lg px-2 py-1.5 text-right text-[15px] font-semibold tabular-nums outline-none" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }} />
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>€</span>
              <button type="button" onClick={() => onChange(lines.filter(x => x.id !== l.id))} aria-label="Supprimer" className="p-1" style={{ color: 'var(--text-secondary)' }}><X size={16} /></button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 pl-[46px]">
              <button type="button" onClick={() => setOpenPicker(openPicker?.id === l.id && openPicker.what === 'day' ? null : { id: l.id, what: 'day' })}
                className="flex-shrink-0 whitespace-nowrap text-[13px] font-semibold" style={{ color: l.day || !l.on ? accent : '#FF453A' }}>{l.day ? `${dayLabel} le ${l.day}` : `${dayLabel} le … (choisis le jour)`}</button>
              {last && c && last[c.id] != null && <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Mois dernier {euro(last[c.id])}</span>}
              {annual && (
                <select value={l.month ?? 0} onChange={e => upd(l.id, { month: Number(e.target.value) || undefined })} aria-label="Fréquence"
                  className="min-w-0 max-w-[60%] truncate rounded-lg bg-transparent px-1 py-0.5 text-right font-medium outline-none" style={{ color: l.month ? '#FF9F0A' : 'var(--text-secondary)', fontSize: 12 }}>
                  <option value={0}>chaque mois</option>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>chaque année en {m}</option>)}
                </select>
              )}
            </div>
            {accounts.length > 1 && (
              <label className="mt-1.5 flex items-center gap-1.5 pl-[46px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                <span className="whitespace-nowrap">{dayLabel === 'Arrive' ? 'Sur' : 'Payée avec'}</span>
                <AccountLogo account={accounts.find(a => a.id === (l.accountId ?? defaultAccount)) ?? null} size={20} />
                <select value={accounts.some(a => a.id === l.accountId) ? l.accountId! : defaultAccount ?? ''} onChange={e => upd(l.id, { accountId: e.target.value === defaultAccount ? null : e.target.value })}
                  aria-label="Compte" className="min-w-0 flex-1 truncate bg-transparent font-semibold outline-none" style={{ color: 'var(--text-primary)', fontSize: 13 }}>
                  {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            )}
            {c && c.subcategories.length > 0 && (
              <label className="mt-1.5 flex items-center gap-1.5 pl-[46px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                <span className="whitespace-nowrap">Sous-catégorie</span>
                <select value={l.subcategory ?? ''} onChange={e => upd(l.id, { subcategory: e.target.value || undefined })} aria-label="Sous-catégorie"
                  className="min-w-0 flex-1 truncate bg-transparent font-semibold outline-none" style={{ color: l.subcategory ? 'var(--text-primary)' : '#FF9F0A', fontSize: 13 }}>
                  <option value="">à choisir</option>
                  {c.subcategories.map(x => <option key={x} value={x}>{x}</option>)}
                </select>
              </label>
            )}
            <label className="mt-1.5 flex items-center gap-1.5 pl-[46px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              <span className="whitespace-nowrap">Jusqu'à</span>
              <select value={l.until ?? ''} onChange={e => upd(l.id, { until: e.target.value || undefined })} aria-label="Date de fin"
                className="min-w-0 flex-1 truncate bg-transparent font-semibold outline-none" style={{ color: l.until ? '#FF9F0A' : 'var(--text-primary)', fontSize: 13 }}>
                <option value="">sans date de fin</option>
                {Array.from({ length: 24 }, (_, i) => format(addMonths(parseISO(`${month}-01`), i), 'yyyy-MM')).map(m => (
                  <option key={m} value={m}>{format(parseISO(`${m}-01`), 'MMMM yyyy', { locale: fr })}{m === month ? ' (ce mois-ci)' : ''}</option>
                ))}
              </select>
            </label>
            {openPicker?.id === l.id && openPicker.what === 'day' && (
              <div className="mt-2 grid grid-cols-7 gap-1">
                {Array.from({ length: 31 }, (_, i) => i + 1).map(n => (
                  <button key={n} type="button" onClick={() => { upd(l.id, { day: n }); setOpenPicker(null); }}
                    className="aspect-square rounded-full text-[13px] font-semibold tabular-nums" style={l.day === n ? { backgroundColor: accent, color: '#FFFFFF' } : { color: 'var(--text-primary)' }}>{n}</button>
                ))}
              </div>
            )}
            {openPicker?.id === l.id && openPicker.what === 'cat' && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {categories.filter(k => !k.hidden).map(k => (
                  <button key={k.id} type="button" onClick={() => { upd(l.id, { categoryId: k.id, subcategory: k.id === l.categoryId ? l.subcategory : undefined }); setOpenPicker(null); }}
                    className="rounded-full px-2.5 py-1 text-[12px] font-medium" style={k.id === l.categoryId ? { backgroundColor: k.color, color: '#FFFFFF' } : { backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}>{k.name}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => onChange([...lines, { id: generateId(), categoryId: categories[categories.length - 1]?.id ?? '', amount: 0, amountText: '', on: true }])}
        className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-[15px] font-semibold" style={{ backgroundColor: `${accent}1F`, color: accent }}>
        <Plus size={18} /> {addLabel}
      </button>
    </div>
  );
}
