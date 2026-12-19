// Les feuilles de l'onglet Budget (« poupées russes ») : catégorie → transactions → détail ; compte → historique, à venir.
import { useMemo, useRef, useState } from 'react';
import { addDays, addMonths, format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ArrowLeftRight, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Pencil, Plus, Scale, Trash2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store/useAppStore';
import { useBudgetStore } from '@/budget/useBudgetStore';
import { useBudgetUI, useSheetZ, type TxFilter } from '@/budget/useBudgetUI';
import { accountOf, KIND_LABEL, monthlyForecast, monthSeries, planBalanceAt, projectAccount, totals, type LedgerEvent } from '@/budget/accounts';
import { euro, euroShort, parseSigned } from '@/budget/format';
import { useHaptics } from '@/hooks/useHaptics';
import type { useBudgetData } from '@/budget/useBudgetData';
import type { Account, Category, Movement } from '@/budget/types';
import { BottomSheet } from '@/components/sport/BottomSheet';
import { Donut, LineChart, Seg } from './charts';
import { splitByCategory } from '@/budget/compute';
import { AccountLogo, CatIcon, DayGroup, DebitRow, SheetTitle, SignToggle, TxRow, groupByDay, signedAmount } from './parts';
import { AccountEditSheet } from './AccountEditSheet';
import { useUndo } from '@/budget/useUndo';

type Data = ReturnType<typeof useBudgetData>;
const monthLabel = (m: string) => format(parseISO(`${m}-01`), 'MMMM yyyy', { locale: fr });
const shiftMonth = (m: string, n: number) => format(addMonths(parseISO(`${m}-01`), n), 'yyyy-MM');

export function BudgetSheets({ data, onPlan }: { data: Data; onPlan: () => void }) {
  const s = useBudgetUI();
  return (
    <>
      <TodaySheet data={data} />
      <MonthInfoSheet data={data} onPlan={onPlan} />
      <FixedSheet data={data} />
      <CategorySheet data={data} />
      <NetWorthSheet data={data} />
      <AccountSheet data={data} />
      <TxListSheet data={data} />
      <TxDetailSheet data={data} />
      <AccountEditSheet open={!!s.accountEdit || s.addAccount} edit={s.accountEdit?.account} onClose={() => s.set({ accountEdit: null, addAccount: false })} />
    </>
  );
}

const Big = ({ label, value, color }: { label: string; value: string; color?: string }) => (
  <div className="min-w-0">
    <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>{label}</p>
    <p className="truncate text-[20px] font-bold tabular-nums" style={{ color: color ?? 'var(--text-primary)' }}>{value}</p>
  </div>
);

function TodaySheet({ data }: { data: Data }) {
  const { today: open, set } = useBudgetUI(useShallow(s => ({ today: s.today, set: s.set })));
  const todayZ = useSheetZ('today');
  const { res, all, today, categories, accounts } = data;
  const ms = all.filter(m => m.date === today && m.adjustDelta == null);
  return (
    <BottomSheet open={open} onClose={() => set({ today: false })} size="compact" z={todayZ} header={<SheetTitle title="Aujourd'hui" />}>
      <div className="space-y-4 px-5 pb-10">
        {res && (
          <div className="grid grid-cols-3 gap-3 rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <Big label="Budget du jour" value={euroShort(res.dailyBudget)} color={res.reduced ? '#FF9F0A' : undefined} />
            <Big label="Dépensé" value={euroShort(res.spentToday)} />
            <Big label="D'avance" value={euroShort(res.bonus)} color="#30D158" />
          </div>
        )}
        {res && (
          <p className="text-[14px] leading-snug" style={{ color: res.reduced ? '#FF9F0A' : 'var(--text-secondary)' }}>
            {res.reduced
              ? (() => { const days = Math.max(1, res.daysInMonth - res.todayIndex + 1); return `Budget du jour réduit : ${euroShort(res.dailyBudget)} au lieu de ${euroShort(res.baseDaily)}. Les jours passés ont dépassé le rythme : il reste ${euroShort(res.dailyBudget * days)} d'enveloppe pour ${days} jour${days > 1 ? 's' : ''} (aujourd'hui compris), soit ${euroShort(res.dailyBudget * days)} ÷ ${days} = ${euroShort(res.dailyBudget)}.`; })()
              : res.bonus > 0.5
                ? `Les jours passés sont restés sous le rythme (${euroShort(res.baseDaily)}/jour) : ${euroShort(res.bonus)} non dépensés sont répartis sur les jours restants.`
                : `Budget du jour = reste de l'enveloppe ÷ jours restants (aujourd'hui compris).`}
          </p>
        )}
        {ms.length ? (
          <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
            {ms.map((m, i) => <TxRow key={m.id} m={m} first={i === 0} category={categories.find(c => c.id === m.categoryId)} account={accounts.find(a => a.id === accountOf(m, accounts))} onClick={() => set({ tx: m })} />)}
          </div>
        ) : <p className="py-6 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>Rien dépensé aujourd'hui.</p>}
      </div>
    </BottomSheet>
  );
}

function MonthInfoSheet({ data, onPlan }: { data: Data; onPlan: () => void }) {
  const { monthInfo, set } = useBudgetUI(useShallow(s => ({ monthInfo: s.monthInfo, set: s.set })));
  const z = useSheetZ('monthInfo');
  const { res, openAdvances, savedThisMonth } = data;
  const accent = useAppStore(s => s.settings.accentColor);
  if (!res) return null;
  const spent = res.variableSpent;
  const row = (label: string, value: string, onClick: () => void, color?: string, hint?: string) => (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" style={{ borderTop: '1px solid var(--border-subtle)' }}>
      <span className="min-w-0">
        <span className="block text-[16px]" style={{ color: 'var(--text-primary)' }}>{label}</span>
        {hint && <span className="block text-[12px]" style={{ color: 'var(--text-secondary)' }}>{hint}</span>}
      </span>
      <span className="flex items-center gap-1 whitespace-nowrap text-[17px] font-bold tabular-nums" style={{ color: color ?? 'var(--text-primary)' }}>{value}<ChevronRight size={16} style={{ color: 'var(--text-secondary)' }} /></span>
    </button>
  );
  return (
    <BottomSheet open={!!monthInfo} onClose={() => set({ monthInfo: null })} size="compact" z={z}
      header={<SheetTitle title={<span className="first-letter:uppercase">{monthInfo ? monthLabel(monthInfo) : ''}</span>} />}>
      <div className="space-y-3 px-5 pb-10">
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <p className="mb-2 text-[13px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Budget du mois (variable)</p>
          <div className="grid grid-cols-3 gap-3">
            <Big label={res.startDate.slice(8, 10) !== '01' ? `Budget (dès le ${Number(res.startDate.slice(8, 10))})` : 'Budget'} value={euroShort(res.variableBudgetFromStart)} />
            <Big label="Dépensé" value={euroShort(spent)} color={spent > res.variableBudgetFromStart ? '#FF453A' : undefined} />
            <Big label="Reste" value={euroShort(res.variableBudgetFromStart - spent)} />
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl [&>button:first-child]:border-t-0" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          {row('Dépenses fixes', euroShort(res.fixedSpent), () => set({ fixed: monthInfo }), undefined, `${euroShort(res.fixedUpcoming)} encore à venir`)}
          {res.offBudgetSpent > 0 && row('Hors budget du jour', euroShort(res.offBudgetSpent), () => set({ txList: { title: 'Hors budget du jour', month: monthInfo!, offBudget: true } }), '#FF9F0A', 'Pris sur l’épargne du mois, pas sur le budget du jour')}
          {openAdvances.length > 0 && row('Avances en attente', euroShort(openAdvances.reduce((a, m) => a + m.amount, 0)), () => set({ txList: { title: 'Avances à récupérer', month: monthInfo!, advance: true } }), '#FF9F0A', 'Hors budget, à te faire rembourser')}
        </div>
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <div className="grid grid-cols-2 gap-3">
            <Big label="Reste à épargner (prévu)" value={euroShort(res.savingsPlanned)} />
            <Big label="Versé sur l'épargne" value={euroShort(savedThisMonth)} color={savedThisMonth > 0 ? '#30D158' : undefined} />
          </div>
          <p className="mt-2 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {res.savingsNow >= 0
              ? <>Au rythme actuel, il resterait <b style={{ color: res.savingsNow < res.savingsPlanned - 0.5 ? '#FF9F0A' : 'var(--text-primary)' }}>{euroShort(res.savingsNow)}</b> à épargner</>
              : <>Au rythme actuel, il manquerait <b style={{ color: '#FF453A' }}>{euroShort(-res.savingsNow)}</b> : rien à épargner ce mois-ci</>}
            {res.offBudgetSpent > 0 ? ' (hors budget du jour compris)' : ''}.
          </p>
        </div>
        <button type="button" onClick={() => { set({ monthInfo: null }); onPlan(); }} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-semibold"
          style={{ backgroundColor: `${accent}22`, color: accent }}><Pencil size={16} /> Modifier le budget du mois</button>
      </div>
    </BottomSheet>
  );
}

function AmountRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-[16px]" style={{ color: 'var(--text-secondary)' }}>{label}</span>
      <span className="text-[18px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(value)}</span>
    </div>
  );
}

function FixedLine({ label, category, date, amount, note, color, onClick, first }: { label: string; category?: Category; date: string; amount: number; note?: string; color?: string; onClick: () => void; first: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-3 py-2.5 text-left" style={{ borderTop: first ? 'none' : '1px solid var(--border-subtle)' }}>
      <CatIcon category={category} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>{label || category?.name || 'Fixe'}</span>
        <span className="block truncate text-[13px]" style={{ color: color ?? 'var(--text-secondary)' }}>{format(parseISO(date), 'd MMMM', { locale: fr })}{note ? ` · ${note}` : ''}</span>
      </span>
      <span className="whitespace-nowrap text-[16px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euro(-amount)}</span>
    </button>
  );
}

/** Dépenses fixes du mois : déjà passées (saisies) et encore à venir, avec leurs totaux */
function FixedSheet({ data }: { data: Data }) {
  const { fixed: month, set } = useBudgetUI(useShallow(s => ({ fixed: s.fixed, set: s.set })));
  const z = useSheetZ('fixed');
  const openEditor = useBudgetStore(s => s.openEditor);
  const { res, list, categories, today } = data;
  const [ask, setAsk] = useState<string | null>(null);
  const rows = useMemo(() => {
    const done: { key: string; label: string; date: string; amount: number; categoryId: string | null; m?: Movement; note?: string }[] = [];
    const todo: { key: string; label: string; date: string; amount: number; categoryId: string; late: boolean; line: { title?: string; amount: number; categoryId: string; accountId?: string | null; subcategory?: string } }[] = [];
    const used = new Set<string>();
    for (const x of res?.fixed ?? []) {
      if (x.status === 'matched' && x.movement) { used.add(x.movement.id); done.push({ key: x.line.id, label: x.line.title || x.movement.title || '', date: x.movement.date, amount: x.movement.amount, categoryId: x.line.categoryId, m: x.movement }); }
      else if (x.status === 'before') done.push({ key: x.line.id, label: x.line.title || '', date: x.date, amount: x.line.amount, categoryId: x.line.categoryId, note: 'Avant le début du budget' });
      else todo.push({ key: x.line.id, label: x.line.title || '', date: x.date, amount: x.line.amount, categoryId: x.line.categoryId, late: x.status === 'late', line: x.line });
    }
    // Fixes saisies hors plan (ex. nouvel abonnement)
    for (const m of list) if (m.type === 'expense' && m.fixed && !m.advance && !used.has(m.id)) done.push({ key: m.id, label: m.title || '', date: m.date, amount: m.amount, categoryId: m.categoryId, m, note: 'Pas dans le plan' });
    done.sort((a, b) => a.date.localeCompare(b.date)); todo.sort((a, b) => a.date.localeCompare(b.date));
    return { done, todo };
  }, [res, list]);
  const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
  const cat = (id: string | null) => categories.find(c => c.id === id);
  return (
    <BottomSheet open={!!month} onClose={() => set({ fixed: null })} z={z}
      header={<SheetTitle title={<span>Dépenses fixes · <span className="first-letter:uppercase">{month ? format(parseISO(`${month}-01`), 'MMMM', { locale: fr }) : ''}</span></span>} />}>
      <div className="space-y-4 px-5 pb-10">
        <div className="grid grid-cols-2 gap-3 rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <Big label="Déjà passées" value={euroShort(sum(rows.done))} />
          <Big label="Encore à venir" value={euroShort(sum(rows.todo))} color={rows.todo.some(x => x.late) ? '#FF9F0A' : undefined} />
        </div>
        {rows.todo.length > 0 && (
          <div>
            <h3 className="mb-2 px-1 text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>À venir</h3>
            <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
              {rows.todo.map((x, i) => {
                const enter = () => { setAsk(null); openEditor({ prefill: { type: 'expense', amount: x.line.amount, date: x.date < today ? today : x.date, categoryId: x.line.categoryId, title: x.line.title, ...(x.line.subcategory ? { subcategory: x.line.subcategory } : {}), fixed: true, cardId: null, ...(x.line.accountId ? { accountId: x.line.accountId } : {}) } as Partial<Movement> }); };
                return (
                  <div key={x.key}>
                    <FixedLine first={i === 0} label={x.label} category={cat(x.categoryId)} date={x.date} amount={x.amount}
                      note={x.late ? "en retard · c'est passé ? Touche pour le saisir" : x.date === today ? "aujourd'hui" : undefined} color={x.late ? '#FF9F0A' : undefined}
                      // Une fixe pas encore passée : on demande avant d'ouvrir la saisie (évite un doublon)
                      onClick={() => (x.late ? enter() : setAsk(ask === x.key ? null : x.key))} />
                    {ask === x.key && (
                      <div className="flex items-center gap-2 px-3 pb-3">
                        <span className="flex-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>Déjà prélevée ?</span>
                        <button type="button" onClick={() => setAsk(null)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Pas encore</button>
                        <button type="button" onClick={enter} className="rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ backgroundColor: '#FF9F0A26', color: '#FF9F0A' }}>Oui, la saisir</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <h3 className="mb-2 px-1 text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>Déjà passées</h3>
          {rows.done.length === 0 ? <p className="py-4 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>Aucune dépense fixe saisie ce mois-ci.</p> : (
            <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
              {rows.done.map((x, i) => <FixedLine key={x.key} first={i === 0} label={x.label} category={cat(x.categoryId)} date={x.date} amount={x.amount} note={x.note} onClick={() => x.m && set({ tx: x.m })} />)}
            </div>
          )}
        </div>
        {!res && <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>Sans budget du mois, seules les dépenses fixes saisies apparaissent.</p>}
      </div>
    </BottomSheet>
  );
}

function CategorySheet({ data }: { data: Data }) {
  const { category, set } = useBudgetUI(useShallow(s => ({ category: s.category, set: s.set })));
  const catZ = useSheetZ('category');
  const { all, categories, plan } = data;
  const [unit, setUnit] = useState<'pct' | 'eur'>('pct');
  const c = categories.find(x => x.id === category?.id);
  const month = category?.month ?? '';
  // Les avances ne comptent pas dans la catégorie (elles ont leur tuile à part)
  const ms = useMemo(() => all.filter(m => m.type === 'expense' && !m.advance && m.categoryId === category?.id && m.date.startsWith(month)), [all, category, month]);
  const total = ms.reduce((a, m) => a + m.amount, 0);
  const subs = useMemo(() => {
    const g = new Map<string, { v: number; n: number }>();
    // Fixe saisie sans sous-catégorie : on reprend celle de sa ligne du plan
    const fromPlan = (m: Movement) => (m.fixed ? plan?.fixed.find(l => l.categoryId === m.categoryId && (l.title ?? '').toLowerCase() === (m.title ?? '').toLowerCase())?.subcategory : undefined);
    for (const m of ms) { const k = m.subcategory ?? fromPlan(m) ?? 'Sans précision'; const e = g.get(k) ?? { v: 0, n: 0 }; e.v += m.amount; e.n++; g.set(k, e); }
    return [...g.entries()].sort((a, b) => b[1].v - a[1].v);
  }, [ms, plan]);
  const shade = (i: number) => (c ? `${c.color}${['', 'CC', '99', '77', '55', '44'][i % 6]}` : '#8E8E93');
  const budget = plan?.budgets[category?.id ?? ''] ?? 0;
  const parts = splitByCategory(ms)[category?.id ?? ''] ?? { variable: 0, fixed: 0, offBudget: 0, advance: 0 };
  const open = (sub?: string) => set({ txList: { title: sub ?? c?.name ?? '', month, categoryId: category!.id, subcategory: sub === 'Sans précision' ? null : sub } });
  return (
    <BottomSheet open={!!category} onClose={() => set({ category: null })} z={catZ}
      header={<SheetTitle title={<span className="flex items-center gap-2"><CatIcon category={c} size={30} />{c?.name}</span>}
        right={<button type="button" onClick={() => open()} className="flex h-9 items-center gap-0.5 rounded-full pl-3 pr-2 text-[17px] font-bold tabular-nums" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} aria-label="Toutes les transactions">{euroShort(total)}<ChevronRight size={18} style={{ color: 'var(--text-secondary)' }} /></button>} />}>
      <div className="space-y-4 px-5 pb-10">
        <p className="text-[15px] first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>{month && monthLabel(month)}</p>
        {(budget > 0 || parts.variable > 0 || parts.fixed > 0 || parts.offBudget > 0) && (
          <div className="space-y-2.5 rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            {budget > 0 ? (
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-[16px]" style={{ color: 'var(--text-secondary)' }}>Budget variable</span>
                  <span className="text-[18px] font-bold tabular-nums" style={{ color: parts.variable > budget ? '#FF453A' : 'var(--text-primary)' }}>{euroShort(parts.variable)} / {euroShort(budget)}</span>
                </div>
                <span className="mt-2 block h-2 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-card)' }}>
                  <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (parts.variable / budget) * 100)}%`, backgroundColor: parts.variable > budget ? '#FF453A' : c?.color }} />
                </span>
              </div>
            ) : parts.variable > 0 && <AmountRow label="Variable (sans budget)" value={parts.variable} />}
            {/* Mêmes tailles que le budget variable : titres à gauche, montants à droite */}
            {parts.offBudget > 0 && <AmountRow label="Hors budget" value={parts.offBudget} />}
            {parts.fixed > 0 && <AmountRow label="Dépenses fixes" value={parts.fixed} />}
          </div>
        )}
        {ms.length > 0 ? (
          <>
            <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>Sous-catégories</h3>
                <Seg value={unit} options={[['pct', '%'], ['eur', '€']]} onChange={setUnit} />
              </div>
              <Donut mode={unit} slices={subs.map(([k, e], i) => ({ id: k, value: e.v, color: shade(i), label: k }))} onPick={k => open(k)} />
            </div>
            {subs.map(([k, e], i) => (
              <button key={k} type="button" onClick={() => open(k)} className="flex w-full items-center gap-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate text-[17px]" style={{ color: 'var(--text-primary)' }}>{k}
                      <span className="rounded-full px-2 py-0.5 text-[12px]" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>{total ? (Math.round((e.v / total) * 10000) / 100).toFixed(2) : 0} %</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-[17px] font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(e.v)}</span>
                      <span className="block text-[12px]" style={{ color: 'var(--text-secondary)' }}>{e.n} op.</span>
                    </span>
                  </span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-secondary)' }}>
                    <span className="block h-full rounded-full" style={{ width: `${total ? (e.v / total) * 100 : 0}%`, backgroundColor: shade(i) }} />
                  </span>
                </span>
                <ChevronRight size={16} style={{ color: 'var(--text-secondary)' }} />
              </button>
            ))}
          </>
        ) : <p className="py-8 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>Aucune dépense ce mois-ci.</p>}
      </div>
    </BottomSheet>
  );
}

/** Transactions correspondant à un filtre (catégorie, sous-catégorie, compte, jour, avances) */
export function filterTx(all: Movement[], f: TxFilter, accounts: Account[], openAdvanceIds?: Set<string>) {
  return all.filter(m => {
    // « Avances à récupérer » : celles qui ne sont pas encore remboursées (même total que la carte)
    if (f.advance) return m.type === 'expense' && !!m.advance && (!openAdvanceIds || openAdvanceIds.has(m.id));
    if (f.offBudget && !(m.type === 'expense' && m.offBudget)) return false;
    if (!m.date.startsWith(f.month)) return false;
    if (f.date && m.date !== f.date) return false;
    if (f.type && m.type !== f.type) return false;
    if (f.categoryId && (m.categoryId !== f.categoryId || m.advance)) return false; // avances : tuile à part
    if (f.subcategory !== undefined && f.categoryId && (m.subcategory ?? null) !== f.subcategory && !(f.subcategory === null && !m.subcategory)) return false;
    if (f.accountId && accountOf(m, accounts) !== f.accountId && m.toAccountId !== f.accountId) return false;
    return m.adjustDelta == null;
  });
}

function TxListSheet({ data }: { data: Data }) {
  const { txList, category, set } = useBudgetUI(useShallow(s => ({ txList: s.txList, category: s.category, set: s.set })));
  const txZ = useSheetZ('txList');
  const { all, categories, accounts } = data;
  const [byAmount, setByAmount] = useState(false);
  const openIds = useMemo(() => new Set(data.openAdvances.map(m => m.id)), [data.openAdvances]);
  // Avances : deux vues qu'on fait glisser — à récupérer / déjà remboursées
  const [adv, setAdv] = useState<'open' | 'done'>('open');
  const isAdv = !!txList?.advance;
  const ms = !txList ? [] : isAdv && adv === 'done'
    ? all.filter(m => m.type === 'expense' && m.advance && !openIds.has(m.id))
    : filterTx(all, txList, accounts, openIds);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; },
    onTouchEnd: (e: React.TouchEvent) => {
      const t = touch.current; touch.current = null;
      if (!t || !isAdv) return;
      const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) setAdv(dx < 0 ? 'done' : 'open');
    },
  };
  const out = ms.filter(m => m.type === 'expense').reduce((a, m) => a + m.amount, 0);
  const inn = ms.filter(m => m.type === 'income').reduce((a, m) => a + m.amount, 0);
  const groups = byAmount ? [['', [...ms].sort((a, b) => b.amount - a.amount)] as [string, Movement[]]] : groupByDay(ms);
  // Changer de mois dans la liste fait suivre la fiche catégorie en dessous (le retour reste sur le même mois)
  const nav = (n: number) => {
    if (!txList) return;
    const month = shiftMonth(txList.month, n);
    set({ txList: { ...txList, month, date: undefined }, ...(category && category.id === txList.categoryId ? { category: { ...category, month } } : {}) });
  };
  return (
    <BottomSheet open={!!txList} onClose={() => { setAdv('open'); set({ txList: null }); }} z={txZ}
      header={
        <div className="px-5 pb-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="min-w-0 truncate text-[20px] font-bold" style={{ color: 'var(--text-primary)' }}>{txList?.title}</h2>
            <button type="button" onClick={() => setByAmount(v => !v)} className="flex-shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
              {byAmount ? 'Par date' : 'Par montant'}
            </button>
          </div>
          {isAdv && (
            <div className="mt-2 flex justify-center">
              <Seg value={adv} onChange={setAdv} options={[['open', 'À récupérer'], ['done', 'Remboursées']]} />
            </div>
          )}
          {!txList?.advance && (
            <div className="mt-1 flex items-center justify-center gap-3">
              <button type="button" onClick={() => nav(-1)} aria-label="Mois précédent" className="p-1" style={{ color: 'var(--text-secondary)' }}><ChevronLeft size={20} /></button>
              <span className="text-[16px] font-semibold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>{txList?.date ? format(parseISO(txList.date), 'd MMMM', { locale: fr }) : txList && monthLabel(txList.month)}</span>
              <button type="button" onClick={() => nav(1)} aria-label="Mois suivant" className="p-1" style={{ color: 'var(--text-secondary)' }}><ChevronRight size={20} /></button>
            </div>
          )}
        </div>
      }>
      <div className="min-h-[60vh] space-y-3 px-5 pb-10" {...swipe}>
        {isAdv ? (
          <div className="flex items-center justify-between rounded-2xl px-4 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <span className="text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>{adv === 'open' ? 'À récupérer' : 'Remboursé'}</span>
            <span className="text-[18px] font-bold tabular-nums" style={{ color: adv === 'open' ? '#FF9F0A' : '#30D158' }}>{euroShort(out)}</span>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-2xl px-4 py-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <span className="text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Total</span>
            <span className="flex gap-3 text-[16px] font-semibold tabular-nums">
              {inn > 0 && <span><span style={{ color: '#30D158' }}>ENTRÉES </span>{euroShort(inn)}</span>}
              {out > 0 && <span><span style={{ color: '#FF453A' }}>SORTIES </span>{euroShort(out)}</span>}
            </span>
          </div>
        )}
        {ms.length === 0 && <p className="py-8 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>
          {isAdv ? (adv === 'open' ? 'Rien à te faire rembourser.' : 'Aucune avance remboursée pour l’instant.') : 'Rien sur cette période.'}</p>}
        {groups.map(([d, list]) => d ? (
          <DayGroup key={d} day={d} ms={list}>
            {list.map((m, i) => <TxRow key={m.id} m={m} first={i === 0} category={categories.find(c => c.id === m.categoryId)} account={accounts.find(a => a.id === accountOf(m, accounts))} onClick={() => set({ tx: m })} />)}
          </DayGroup>
        ) : (
          <div key="all" className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
            {list.map((m, i) => <TxRow key={m.id} m={m} first={i === 0} category={categories.find(c => c.id === m.categoryId)} account={accounts.find(a => a.id === accountOf(m, accounts))} onClick={() => set({ tx: m })} />)}
          </div>
        ))}
      </div>
    </BottomSheet>
  );
}

function TxDetailSheet({ data }: { data: Data }) {
  const { tx, set } = useBudgetUI(useShallow(s => ({ tx: s.tx, set: s.set })));
  const detailZ = useSheetZ('tx');
  const { openEditor, deleteMovement, saveMovement } = useBudgetStore(useShallow(s => ({ openEditor: s.openEditor, deleteMovement: s.deleteMovement, saveMovement: s.saveMovement })));
  const { categories, accounts, all } = data;
  const [confirm, setConfirm] = useState(false);
  const m = tx ? all.find(x => x.id === tx.id) ?? tx : null;
  const c = categories.find(x => x.id === m?.categoryId);
  const a = m ? accounts.find(x => x.id === accountOf(m, accounts)) : null;
  const to = m?.toAccountId ? accounts.find(x => x.id === m.toAccountId) : null;
  const pay = a?.kind === 'card' && a.payFrom ? accounts.find(x => x.id === a.payFrom) : null;
  const close = () => { setConfirm(false); set({ tx: null }); };
  if (!m) return <BottomSheet open={false} onClose={close}>{null}</BottomSheet>;
  const v = signedAmount(m);
  const adjust = m.adjustDelta != null;
  return (
    <BottomSheet open={!!tx} onClose={close} z={detailZ} size="large">
      <div className="space-y-4 px-5 pb-10 pt-2">
        <div className="flex flex-col items-center gap-2">
          <CatIcon category={c} size={56} transfer={m.type === 'transfer' && !adjust} adjust={adjust} />
          <p className="max-w-full text-center text-[17px] font-semibold [overflow-wrap:anywhere]" style={{ color: 'var(--text-primary)' }}>{adjust ? 'Ajustement du solde' : m.title || (m.type === 'transfer' ? 'Virement' : c?.name ?? 'Sans catégorie')}</p>
          <p className="text-[38px] font-bold tabular-nums" style={{ color: m.type === 'transfer' && !adjust ? 'var(--text-primary)' : v >= 0 ? '#30D158' : '#FF453A' }}>
            {m.type === 'transfer' && !adjust ? euro(m.amount) : euro(v, true)}
          </p>
          <p className="text-[15px] first-letter:uppercase" style={{ color: 'var(--text-secondary)' }}>{format(parseISO(m.date), 'EEEE d MMMM yyyy', { locale: fr })}</p>
        </div>
        <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          {m.type !== 'transfer' && <DetailRow label="Catégorie" onClick={c ? () => set({ tx: null, category: { id: c.id, month: m.date.slice(0, 7) } }) : undefined}>
            <CatIcon category={c} size={22} />{c?.name ?? '—'}{m.subcategory ? ` › ${m.subcategory}` : ''}
          </DetailRow>}
          {a && <DetailRow label={m.type === 'transfer' && !adjust ? 'De' : 'Compte'} onClick={() => set({ tx: null, account: a.id })}><AccountLogo account={a} size={22} />{a.name}</DetailRow>}
          {to && <DetailRow label="Vers" onClick={() => set({ tx: null, account: to.id })}><AccountLogo account={to} size={22} />{to.name}</DetailRow>}
          {pay && a?.deferred && <DetailRow label="Prélevée sur">{pay.name}{a.debitDay ? ` · le ${a.debitDay === 'last' ? 'dernier jour' : a.debitDay}` : ''}</DetailRow>}
          {m.fixed && <DetailRow label="Type">Fixe, chaque mois</DetailRow>}
          {m.advance && <DetailRow label="Avance">À me faire rembourser</DetailRow>}
          {m.offBudget && <DetailRow label="Budget">Hors budget du jour</DetailRow>}
          {m.type === 'expense' && !m.advance && !m.offBudget && !m.fixed && <DetailRow label="Budget">Dans le budget du {format(parseISO(m.date), 'd MMM', { locale: fr })}</DetailRow>}
          {m.note && <DetailRow label="Note">{m.note}</DetailRow>}
        </div>
        {!adjust && (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => { close(); openEditor({ movement: m }); }} className="flex items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}><Pencil size={17} /> Modifier</button>
            <button type="button" onClick={() => { close(); openEditor({ prefill: { ...m, id: undefined as unknown as string, createdAt: undefined as unknown as number, reimburses: undefined, date: format(new Date(), 'yyyy-MM-dd') } }); }} className="flex items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}><Copy size={17} /> Dupliquer</button>
          </div>
        )}
        <button type="button" onClick={() => { if (!confirm) { setConfirm(true); return; } deleteMovement(m.id); const gone = m; useUndo.getState().show(`Supprimé · ${gone.title || c?.name || 'opération'} · ${euro(gone.amount)}`, () => saveMovement(gone)); close(); }}
          className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[16px] font-semibold" style={{ backgroundColor: confirm ? '#FF453A' : 'var(--bg-secondary)', color: confirm ? '#fff' : '#FF453A' }}>
          <Trash2 size={17} /> {confirm ? 'Confirmer la suppression' : 'Supprimer'}
        </button>
      </div>
    </BottomSheet>
  );
}

function DetailRow({ label, children, onClick }: { label: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" style={{ borderTop: '1px solid var(--border-subtle)' }}>
      <span className="text-[15px]" style={{ color: 'var(--text-secondary)' }}>{label}</span>
      <span className="flex min-w-0 items-center gap-2 text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>{children}{onClick && <ChevronRight size={16} style={{ color: 'var(--text-secondary)' }} />}</span>
    </button>
  );
}

/** Ce qui arrive sur un compte et son solde prévu : une seule source, le ledger (voir projectAccount) */
function useProjection(data: Data, a: Account | undefined) {
  const { resNow, ledger, accounts, today } = data;
  return useMemo(() => (a ? projectAccount(a, accounts, ledger, resNow, today) : null), [a, accounts, ledger, resNow, today]);
}

function AccountSheet({ data }: { data: Data }) {
  const { account: id, set } = useBudgetUI(useShallow(s => ({ account: s.account, set: s.set })));
  const accZ = useSheetZ('account');
  const accent = useAppStore(s => s.settings.accentColor);
  const { ledger, accounts, all, categories, today, resNow, planNow } = data;
  const { openEditor, saveMovement, saveAccounts, deleteMovement } = useBudgetStore(useShallow(s => ({ openEditor: s.openEditor, saveMovement: s.saveMovement, saveAccounts: s.saveAccounts, deleteMovement: s.deleteMovement })));
  const { vibrateSuccess } = useHaptics();
  const [adjusting, setAdjusting] = useState<string | null>(null);
  /** Date du solde saisi : aujourd'hui (maintenant) ou un jour passé (au matin, opérations depuis recalculées) */
  const [adjustDate, setAdjustDate] = useState('');
  const [scale, setScale] = useState<'month' | 'day'>('month');
  const a = accounts.find(x => x.id === id);
  const proj = useProjection(data, a);
  // Fiche d'une carte : son propre prélèvement est déjà affiché sur le compte qui paie, inutile ici
  const upLines = (proj?.lines ?? []).filter(l => !(a?.kind === 'card' && l.kind === 'debit' && l.cardId === a.id));
  const balance = a ? ledger.balance(a.id) : 0;
  const end = proj?.withBudget ? proj.end : null;
  const series = useMemo(() => {
    if (!a) return [];
    const forecast = end != null && planNow && resNow
      ? { endOfThisMonth: end, monthly: monthlyForecast(a, accounts, ledger, planNow, resNow.variableBudget, resNow.variableLeft) } : null;
    return monthSeries(upTo => ledger.balance(a.id, upTo), a.startDate, today, forecast);
  }, [a, ledger, today, accounts, planNow, resNow, end]);
  // Par jour : les 30 derniers jours, puis la prévision jusqu'à la fin du mois. Étiquettes : « 16 nov », « 1 déc »,
  // repère « auj. » (toujours affiché)
  const daily = useMemo(() => {
    if (!a) return [];
    const lab = (d: string, first: boolean) => {
      const n = Number(d.slice(8, 10));
      return first || n === 1 ? `${n} ${format(parseISO(d), 'MMM', { locale: fr }).replace('.', '')}` : String(n);
    };
    const out: { key: string; label: string; value: number; projected?: boolean }[] = [];
    for (let k = 29; k >= 0; k--) {
      const d = format(addDays(parseISO(today), -k), 'yyyy-MM-dd');
      if (d < a.startDate) continue;
      out.push({ key: d, label: k === 0 ? 'auj.' : lab(d, out.length === 0), value: ledger.balance(a.id, d) });
    }
    for (const p of proj?.points.slice(1) ?? []) out.push({ key: `${p.date}p`, label: lab(p.date, false), value: p.value, projected: true });
    return out;
  }, [a, ledger, today, proj]);
  const dailyForced = useMemo(() => daily.filter((p, i) => i === 0 || p.label.includes(' ')).map(p => p.key), [daily]);
  // Historique : opérations, virements (signés selon le sens) et prélèvements de carte
  const history = useMemo(() => {
    if (!a) return [] as [string, LedgerEvent[]][];
    const evs = ledger.events.filter(e => e.account === a.id && e.date <= today).slice(-150).reverse();
    const g = new Map<string, LedgerEvent[]>();
    for (const e of evs) g.set(e.date, [...(g.get(e.date) ?? []), e]);
    return [...g.entries()];
  }, [a, ledger, today]);
  const close = () => { setAdjusting(null); setAdjustDate(''); set({ account: null }); };
  if (!a) return <BottomSheet open={false} onClose={close}>{null}</BottomSheet>;
  const owed = a.kind === 'card' ? -Math.min(balance, 0) : 0;
  const pay = a.payFrom ? accounts.find(x => x.id === a.payFrom) : null;
  const adjustValue = adjusting == null ? null : parseSigned(adjusting);
  const adjustOn = adjustDate && adjustDate < today ? adjustDate : today;
  const adjustPlan = adjustValue == null ? null : planBalanceAt(a, accounts, all, adjustOn, a.kind === 'card' ? -Math.abs(adjustValue) : adjustValue, today);
  const saveAdjust = () => {
    if (!adjustPlan) return; // champ vide ou invalide : rien ne change
    if (adjustPlan.mode === 'restart') {
      saveAccounts(adjustPlan.nextAccounts);
      for (const id of adjustPlan.removed) deleteMovement(id);
    } else if (adjustPlan.delta) {
      saveMovement({ type: 'transfer', amount: Math.abs(adjustPlan.delta), date: adjustPlan.date, categoryId: null, accountId: a.id, adjustDelta: adjustPlan.delta, title: 'Ajustement du solde' });
    }
    vibrateSuccess(); setAdjusting(null); setAdjustDate('');
  };
  const months = series.map(p => {
    const m = format(parseISO(`${p.month}-01`), 'MMM', { locale: fr }).replace('.', '');
    const label = p.month === today.slice(0, 7) ? (p.projected ? `fin ${m}` : 'auj.') : m;
    return { key: `${p.month}${p.projected ? 'p' : ''}`, label, value: p.value, projected: p.projected };
  });
  const chart = scale === 'month' ? months : daily;
  const cardOf = (cid?: string) => accounts.find(x => x.id === cid);
  return (
    <BottomSheet open={!!id} onClose={close} z={accZ}
      header={<SheetTitle title={<span className="flex items-center gap-2"><span className="truncate">{a.name}</span>{a.hidden && <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>Masqué</span>}</span>} right={<button type="button" onClick={() => set({ accountEdit: { account: a } })} className="rounded-full px-3 py-1.5 text-[14px] font-semibold" style={{ backgroundColor: `${accent}22`, color: accent }}>Modifier</button>} />}>
      <div className="space-y-4 px-5 pb-12">
        <div className="rounded-3xl p-4" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <div className="flex items-center gap-3">
            <AccountLogo account={a} size={44} />
            <span className="text-[15px]" style={{ color: 'var(--text-secondary)' }}>{a.kind === 'card' ? (a.deferred ? 'Carte à débit différé' : 'Carte à débit immédiat') : KIND_LABEL[a.kind]}</span>
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>Solde</p>
              {/* Même règle que les comptes : négatif = en rouge avec le signe moins */}
              <p className="truncate text-[34px] font-bold leading-tight tabular-nums" style={{ color: balance < 0 ? '#FF453A' : 'var(--text-primary)' }}>{euroShort(balance)}</p>
            </div>
            <div className="flex flex-shrink-0 gap-2">
              <button type="button" onClick={() => openEditor({ prefill: { type: 'expense', accountId: a.id, cardId: a.kind === 'card' ? a.id : null } as Partial<Movement> })}
                className="flex h-12 w-12 items-center justify-center rounded-2xl text-white" style={{ backgroundColor: '#FF9F0A' }} aria-label="Nouvelle transaction"><Plus size={24} /></button>
              <button type="button" onClick={() => openEditor({ prefill: { type: 'transfer', accountId: a.id } as Partial<Movement> })}
                className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ backgroundColor: '#FFD60A', color: '#111' }} aria-label="Virement"><ArrowLeftRight size={22} /></button>
            </div>
          </div>
          {(a.limit ?? 0) > 0 && (a.kind === 'card' || balance < 0) && (
            <div className="mt-3">
              <div className="flex justify-between text-[14px]" style={{ color: 'var(--text-secondary)' }}>
                <span>{a.kind === 'card' ? 'Plafond' : 'Découvert autorisé'}</span>
                <span className="tabular-nums">{euroShort(a.kind === 'card' ? owed : -balance)} / {euroShort(a.limit!)}</span>
              </div>
              <span className="mt-1 block h-2 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-card)' }}>
                {(() => { const r = (a.kind === 'card' ? owed : -balance) / a.limit!; return <span className="block h-full rounded-full" style={{ width: `${Math.min(100, r * 100)}%`, backgroundColor: r > 1 ? '#FF453A' : r >= 0.8 ? '#FF9F0A' : accent }} />; })()}
              </span>
            </div>
          )}
          {a.kind === 'card' && pay && (
            <button type="button" onClick={() => set({ account: pay.id })} className="mt-3 flex w-full items-center gap-2 border-t pt-3 text-left text-[15px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
              <span style={{ color: 'var(--text-secondary)' }}>{a.deferred ? `Prélevée${a.debitDay ? ` le ${a.debitDay === 'last' ? 'dernier jour' : a.debitDay}` : ''} sur` : 'Débite'}</span>
              <AccountLogo account={pay} size={22} /><span className="truncate font-semibold">{pay.name}</span><ChevronRight size={16} className="ml-auto flex-shrink-0" style={{ color: 'var(--text-secondary)' }} />
            </button>
          )}
          {a.kind === 'card' && a.deferred && a.debitDay != null && (
            <p className="mt-1.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {/* Même règle que le calcul : jour ≤ 15 → achats du mois précédent ; sinon du jour J du mois d'avant à J−1 */}
              {a.debitDay === 'last' ? 'Achats du mois en cours, prélevés le dernier jour'
                : a.debitDay <= 15 ? `Achats du mois précédent, prélevés le ${a.debitDay}`
                : `Achats du ${a.debitDay} du mois d'avant au ${a.debitDay - 1}, prélevés le ${a.debitDay}`}
            </p>
          )}
          {adjusting == null ? (
            <button type="button" onClick={() => setAdjusting(String(a.kind === 'card' ? owed : balance).replace('.', ','))}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[15px] font-semibold" style={{ backgroundColor: 'var(--bg-card)', color: accent }}>
              <Scale size={16} /> Ajuster le solde
            </button>
          ) : (
            <div className="mt-3">
              <div className="flex items-center gap-2">
                {a.kind !== 'card' && <SignToggle value={adjusting} onChange={setAdjusting} />}
                <input autoFocus inputMode="decimal" value={adjusting} onChange={e => setAdjusting(e.target.value.replace(/[^\d,.\-−\s]/g, ''))}
                  onKeyDown={e => { if (e.key === 'Enter') saveAdjust(); if (e.key === 'Escape') setAdjusting(null); }}
                  aria-label={a.kind === 'card' ? 'Montant dû réel' : 'Solde réel'} placeholder={a.kind === 'card' ? 'Montant dû réel' : 'Solde réel'}
                  className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-[18px] font-semibold tabular-nums outline-none" style={{ backgroundColor: 'var(--bg-card)', color: adjustValue != null && adjustValue < 0 && a.kind !== 'card' ? '#FF453A' : 'var(--text-primary)' }} />
                <button type="button" onClick={() => { setAdjusting(null); setAdjustDate(''); }} className="flex h-11 w-11 items-center justify-center rounded-xl" style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-secondary)' }} aria-label="Annuler"><X size={20} /></button>
                <button type="button" onClick={saveAdjust} disabled={adjustValue == null} className="flex h-11 w-11 items-center justify-center rounded-xl text-white disabled:opacity-40" style={{ backgroundColor: accent }} aria-label="Valider le solde"><Check size={20} /></button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold">
                <span className="mr-0.5 font-medium" style={{ color: 'var(--text-secondary)' }}>Solde</span>
                {([['', 'maintenant'], ...(today.slice(8) !== '01' ? [[`${today.slice(0, 8)}01`, `au 1er ${format(parseISO(today), 'MMM', { locale: fr })}`]] : [])] as [string, string][]).map(([v, l]) => (
                  <button key={l} type="button" onPointerDown={e => e.preventDefault()} onClick={() => setAdjustDate(v)} className="rounded-full px-2.5 py-1.5"
                    style={{ backgroundColor: adjustDate === v ? accent : 'var(--bg-card)', color: adjustDate === v ? '#fff' : 'var(--text-primary)' }}>{l}</button>
                ))}
                <label className="relative rounded-full px-2.5 py-1.5" style={{ backgroundColor: adjustDate && !adjustDate.endsWith('-01') ? accent : 'var(--bg-card)', color: adjustDate && !adjustDate.endsWith('-01') ? '#fff' : 'var(--text-primary)' }}>
                  {adjustDate && !adjustDate.endsWith('-01') ? `au ${format(parseISO(adjustDate), 'd MMM', { locale: fr })}` : 'autre date'}
                  <input type="date" value={adjustDate || today} max={today} aria-label="Date du solde" onChange={e => setAdjustDate(e.target.value && e.target.value < today ? e.target.value : '')} className="absolute inset-0 opacity-0" />
                </label>
              </div>
              {adjustDate && adjustPlan && (
                <p className="mt-1.5 px-1 text-[13px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  Solde au matin du {format(parseISO(adjustOn), 'd MMMM', { locale: fr })} : les opérations depuis cette date s'ajoutent et se retirent.
                  Aujourd'hui : <b style={{ color: 'var(--text-primary)' }}>{euroShort(a.kind === 'card' ? -adjustPlan.todayBalance : adjustPlan.todayBalance)}</b>
                  {adjustPlan.removed.length ? ` · remplace ${adjustPlan.removed.length} ajustement${adjustPlan.removed.length > 1 ? 's' : ''} précédent${adjustPlan.removed.length > 1 ? 's' : ''}` : ''}.
                </p>
              )}
              {adjusting.trim() !== '' && adjustValue == null && <p className="mt-1.5 px-1 text-[13px]" style={{ color: '#FF453A' }}>Montant invalide (ex. 1 234,56)</p>}
              {adjustValue != null && adjusting.includes('.') && <p className="mt-1.5 px-1 text-[13px] font-semibold tabular-nums" style={{ color: '#FF9F0A' }}>= {euro(adjustValue)}</p>}
            </div>
          )}
        </div>

        {proj && (upLines.length > 0 || end != null) && (
          <div>
            <h3 className="mb-2 px-1 text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>À venir</h3>
            <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              {upLines.map((l, i) => {
                const card = l.kind === 'debit' ? cardOf(l.cardId) : undefined;
                const c = l.categoryId ? categories.find(k => k.id === l.categoryId) : undefined;
                return (
                  <button key={l.key} type="button" onClick={() => { if (card && card.id !== a.id) set({ account: card.id }); }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left" style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none' }}>
                    {card ? <AccountLogo account={card} size={30} /> : <CatIcon category={c} size={30} />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium" style={{ color: 'var(--text-primary)' }}>{card ? (card.id === a.id ? 'Prélèvement' : `Prélèvement ${card.name}`) : l.label || c?.name || (l.kind === 'income' ? 'Recette' : 'Fixe')}</span>
                      <span className="block text-[13px]" style={{ color: l.date < today ? '#FF9F0A' : 'var(--text-secondary)' }}>{l.date < today ? 'En retard · ' : ''}{format(parseISO(l.date), 'd MMMM', { locale: fr })}</span>
                    </span>
                    <span className="whitespace-nowrap text-[17px] font-bold tabular-nums" style={{ color: l.amount >= 0 ? '#30D158' : 'var(--text-primary)' }}>{euroShort(l.amount, l.amount > 0)}</span>
                  </button>
                );
              })}
              {end != null && (
                <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: proj.lines.length ? '1px solid var(--border-subtle)' : 'none' }}>
                  <span className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>Fin du mois prévue</span>
                  <span className="whitespace-nowrap text-[19px] font-bold tabular-nums" style={{ color: end < -(a.limit ?? 0) ? '#FF453A' : end < 0 ? '#FF9F0A' : '#30D158' }}>{euroShort(end)}</span>
                </div>
              )}
            </div>
            {proj.overdraftFrom && proj.gap >= 1 && proj.low && (
              <p className="mt-2 px-1 text-[14px] font-semibold leading-snug" style={{ color: '#FF453A' }}>
                {proj.limit > 0 ? `Dépasse le découvert autorisé (−${euroShort(proj.limit)})` : 'Passe sous 0 €'}{' '}
                {proj.overdrawnNow ? 'dès maintenant' : proj.overdraftFrom === today ? "dès aujourd'hui" : `le ${format(parseISO(proj.overdraftFrom), 'd MMMM', { locale: fr })}`} :
                point bas {euroShort(proj.low.amount)} le {format(parseISO(proj.low.date), 'd MMMM', { locale: fr })}
                {proj.recovery ? `, avant ${proj.recovery.label || 'la recette'} le ${format(parseISO(proj.recovery.date), 'd MMMM', { locale: fr })}` : ''}.
              </p>
            )}
            {end != null && (
              <p className="mt-1.5 px-1 text-[13px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                Prévision = solde actuel {euroShort(proj.nowBalance)} + à venir{proj.perDay > 0 ? ` − budget du jour (≈ ${euroShort(proj.perDay)}/jour jusqu'à la fin du mois)` : ''}.
              </p>
            )}
          </div>
        )}

        {chart.length > 1 && (
          <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <div className="mb-1 flex items-center justify-between px-1">
              <h3 className="text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Évolution</h3>
              <Seg value={scale} options={[['day', 'Jour'], ['month', 'Mois']]} onChange={setScale} />
            </div>
            <LineChart key={scale} points={chart} color={accent} markKey={scale === 'day' ? today : undefined} forceLabels={scale === 'day' ? dailyForced : undefined} />
            {chart.some(p => p.projected) && <p className="mt-1 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>Pointillés : prévision{scale === 'day' ? " jusqu'à la fin du mois" : ''}</p>}
          </div>
        )}

        <div>
          <h3 className="mb-2 px-1 text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Opérations</h3>
          {history.length === 0 && <p className="py-4 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>{a.kind === 'card' && !a.deferred ? 'Les achats de cette carte sortent directement du compte débité.' : 'Aucune opération.'}</p>}
          <div className="space-y-3">
            {history.slice(0, 30).map(([d, evs]) => (
              <DayGroup key={d} day={d} totals={{ inn: evs.reduce((s, e) => s + Math.max(e.delta, 0), 0), out: evs.reduce((s, e) => s + Math.max(-e.delta, 0), 0) }}>
                {evs.map((e, i) => e.kind === 'debit' || !e.movement ? (
                  <DebitRow key={`${e.kind}-${e.cardId}-${i}`} card={cardOf(e.cardId)} own={e.cardId === a.id} delta={e.delta} first={i === 0}
                    onClick={e.cardId && e.cardId !== a.id ? () => set({ account: e.cardId! }) : undefined} />
                ) : (
                  <TxRow key={`${e.movement.id}-${i}`} m={e.movement} first={i === 0} delta={e.delta} category={categories.find(c => c.id === e.movement!.categoryId)}
                    onClick={() => set({ tx: all.find(x => x.id === e.movement!.id) ?? e.movement! })} />
                ))}
              </DayGroup>
            ))}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

function NetWorthSheet({ data }: { data: Data }) {
  const { netWorth, set } = useBudgetUI(useShallow(s => ({ netWorth: s.netWorth, set: s.set })));
  const nwZ = useSheetZ('netWorth');
  const accent = useAppStore(s => s.settings.accentColor);
  const { accounts, ledger, today } = data;
  const [sel, setSel] = useState<'net' | 'have' | 'owe' | string>('net');
  const [pick, setPick] = useState(false);
  const first = accounts.map(a => a.startDate).sort()[0] ?? today;
  const series = useMemo(() => monthSeries(upTo => {
    if (sel === 'net' || sel === 'have' || sel === 'owe') { const t = totals(accounts, ledger, upTo); return sel === 'net' ? t.net : sel === 'have' ? t.have : t.owe; }
    return ledger.balance(sel, upTo);
  }, first, today, null), [sel, accounts, ledger, today, first]);
  const label = sel === 'net' ? 'Patrimoine net' : sel === 'have' ? "Ce que j'ai" : sel === 'owe' ? 'Ce que je dois' : accounts.find(a => a.id === sel)?.name ?? '';
  const pts = series.map(p => ({ key: p.month, label: format(parseISO(`${p.month}-01`), 'MMM', { locale: fr }).replace('.', ''), value: p.value }));
  return (
    <BottomSheet open={netWorth} onClose={() => set({ netWorth: false })} z={nwZ} header={<SheetTitle title="Évolution" />}>
      <div className="space-y-4 px-5 pb-10">
        <div className="relative rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <div className="mb-1 flex items-center justify-between px-1">
            <button type="button" onClick={() => setPick(p => !p)} className="flex items-center gap-1 text-[16px] font-semibold" style={{ color: accent }}>{label}<ChevronDown size={16} /></button>
            <span className="text-[18px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(series[series.length - 1]?.value ?? 0)}</span>
          </div>
          {pick && (
            <div className="absolute left-3 top-11 z-10 max-h-72 w-60 overflow-y-auto overscroll-contain rounded-2xl p-1 shadow-xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
              {[['net', 'Patrimoine net'], ['have', "Ce que j'ai"], ['owe', 'Ce que je dois'], ...accounts.filter(a => !a.hidden).map(a => [a.id, a.name])].map(([k, l]) => (
                <button key={k} type="button" onClick={() => { setSel(k); setPick(false); }} className="block w-full rounded-xl px-3 py-2.5 text-left text-[15px]"
                  style={{ color: sel === k ? accent : 'var(--text-primary)', fontWeight: sel === k ? 700 : 400 }}>{l}</button>
              ))}
            </div>
          )}
          <LineChart points={pts} color={accent} />
        </div>
        <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          {[...series].reverse().map((p, i, arr) => {
            const prev = arr[i + 1]?.value;
            const diff = prev == null ? null : p.value - prev;
            return (
              <button key={p.month} type="button" onClick={() => set({ txList: { title: label, month: p.month, accountId: sel.length > 4 ? sel : undefined } })}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left" style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none' }}>
                <span className="text-[17px] font-semibold first-letter:uppercase" style={{ color: 'var(--text-primary)' }}>{monthLabel(p.month)}</span>
                <span className="text-right">
                  <span className="block text-[17px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(p.value)}</span>
                  {diff != null && <span className="block text-[13px] tabular-nums" style={{ color: diff >= 0 ? '#30D158' : '#FF453A' }}>{euroShort(diff, true)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}

