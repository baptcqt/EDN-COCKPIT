// Vue 3 — Transactions : calendrier repliable + liste par jour, ou statistiques du mois.
import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { getDaysInMonth, parseISO, getDay } from 'date-fns';
import { accountOf } from '@/budget/accounts';
import { toLocalDateStr } from '@/lib/dateUtils';
import { useBudgetUI } from '@/budget/useBudgetUI';
import { euroShort } from '@/budget/format';
import { useHaptics } from '@/hooks/useHaptics';
import type { useBudgetData } from '@/budget/useBudgetData';
import type { Movement } from '@/budget/types';
import { Donut, LineChart, Seg } from './charts';
import { DayGroup, TxRow, groupByDay, AccountLogo } from './parts';

type Data = ReturnType<typeof useBudgetData>;
const CAL_KEY = 'planneros:budget-cal-open';

export function TransactionsView({ data, month, accent }: { data: Data; month: string; accent: string }) {
  const { list, categories, accounts } = data;
  const ui = useBudgetUI(s => s.set);
  const { vibrateLight } = useHaptics();
  const [mode, setMode] = useState<'list' | 'stats'>('list');
  const [calOpen, setCalOpen] = useState(() => { try { return localStorage.getItem(CAL_KEY) !== '0'; } catch { return true; } });
  const [flow, setFlow] = useState<'expense' | 'income' | null>(null);
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const toggleCal = () => setCalOpen(o => { try { localStorage.setItem(CAL_KEY, o ? '0' : '1'); } catch { /* */ } return !o; });

  const inn = list.filter(m => m.type === 'income' && !m.advance).reduce((a, m) => a + m.amount, 0);
  // « Toutes les sorties » : même périmètre ici et dans Stats (avances comprises, signalées à part)
  const out = list.filter(m => m.type === 'expense').reduce((a, m) => a + m.amount, 0);
  const advances = list.filter(m => m.type === 'expense' && m.advance).reduce((a, m) => a + m.amount, 0);
  const shown = flow ? list.filter(m => m.type === flow) : list;
  const days = groupByDay(shown);
  const cat = (m: Movement) => categories.find(c => c.id === m.categoryId);
  const acc = (m: Movement) => accounts.find(a => a.id === accountOf(m, accounts));

  return (
    <div className="space-y-4 px-4 pb-32 pt-2">
      <div className="flex items-center justify-between gap-2">
        <Seg value={mode} options={[['list', 'Liste'], ['stats', 'Stats']]} onChange={v => { vibrateLight(); setMode(v); }} />
        {mode === 'list' && (
          <button type="button" onClick={() => { vibrateLight(); toggleCal(); }} className="flex h-9 w-9 items-center justify-center rounded-full"
            style={{ backgroundColor: calOpen ? `${accent}26` : 'var(--bg-secondary)', color: calOpen ? accent : 'var(--text-secondary)' }} aria-label={calOpen ? 'Cacher le calendrier' : 'Afficher le calendrier'}>
            <CalendarDays size={18} />
          </button>
        )}
      </div>

      {mode === 'list' ? (
        <>
          <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-card)' }}>
            {calOpen && <MonthCalendar month={month} list={list} focus={focusDay} onPick={d => {
              vibrateLight(); setFocusDay(d);
              document.querySelector(`[data-day="${d}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }} />}
            <div className={`grid grid-cols-3 text-center ${calOpen ? 'mt-3 border-t pt-3' : ''}`} style={{ borderColor: 'var(--border-subtle)' }}>
              <button type="button" onClick={() => setFlow(f => (f === 'income' ? null : 'income'))} className="rounded-xl py-1" style={{ backgroundColor: flow === 'income' ? '#30D1581F' : 'transparent' }}>
                <span className="block text-[13px]" style={{ color: 'var(--text-secondary)' }}>Entrées</span>
                <span className="block whitespace-nowrap text-[16px] font-bold tabular-nums" style={{ color: '#30D158' }}>{euroShort(inn)}</span>
              </button>
              <button type="button" onClick={() => setFlow(f => (f === 'expense' ? null : 'expense'))} className="rounded-xl py-1" style={{ backgroundColor: flow === 'expense' ? '#FF453A1F' : 'transparent' }}>
                <span className="block whitespace-nowrap text-[13px]" style={{ color: 'var(--text-secondary)' }}>Toutes les sorties</span>
                <span className="block whitespace-nowrap text-[16px] font-bold tabular-nums" style={{ color: '#FF453A' }}>{euroShort(out)}</span>
                {advances > 0 && <span className="block whitespace-nowrap text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>dont avances {euroShort(advances)}</span>}
              </button>
              <div className="py-1">
                <span className="block text-[13px]" style={{ color: 'var(--text-secondary)' }}>Solde</span>
                <span className="block whitespace-nowrap text-[16px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{euroShort(inn - out)}</span>
              </div>
            </div>
          </div>
          {days.length === 0 && <p className="py-8 text-center text-[15px]" style={{ color: 'var(--text-secondary)' }}>Aucune transaction ce mois-ci.</p>}
          {days.map(([d, ms]) => (
            <DayGroup key={d} day={d} ms={ms}>
              {ms.map((m, i) => <TxRow key={m.id} m={m} first={i === 0} category={cat(m)} account={accounts.length > 1 ? acc(m) : null} onClick={() => { vibrateLight(); ui({ tx: m }); }}
                route={m.type === 'transfer' && m.adjustDelta == null ? `${acc(m)?.name ?? '?'} → ${accounts.find(a => a.id === m.toAccountId)?.name ?? '?'}` : undefined} />)}
            </DayGroup>
          ))}
        </>
      ) : (
        <Stats data={data} month={month} accent={accent} />
      )}
    </div>
  );
}

function MonthCalendar({ month, list, focus, onPick }: { month: string; list: Movement[]; focus: string | null; onPick: (d: string) => void }) {
  const n = getDaysInMonth(parseISO(`${month}-01`));
  const lead = (getDay(parseISO(`${month}-01`)) + 6) % 7;
  const today = toLocalDateStr();
  const sums = new Map<string, { i: number; o: number }>();
  for (const m of list) {
    const s = sums.get(m.date) ?? { i: 0, o: 0 };
    if (m.type === 'income') s.i += m.amount; else if (m.type === 'expense') s.o += m.amount;
    sums.set(m.date, s);
  }
  const short = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : v < 1 ? '<1' : String(Math.round(v)));
  return (
    <div>
      <div className="grid grid-cols-7 pb-1 text-center text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: n }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, '0')}`;
          const s = sums.get(d);
          return (
            <button key={d} type="button" onClick={() => s && onPick(d)} className="flex h-[52px] flex-col items-center rounded-lg pt-1"
              style={{ backgroundColor: focus === d ? 'var(--bg-secondary)' : 'transparent', outline: d === today ? '1.5px solid var(--text-secondary)' : 'none' }}>
              <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{i + 1}</span>
              {s && s.i > 0 && <span className="text-[10px] font-semibold leading-tight" style={{ color: '#30D158' }}>{short(s.i)}</span>}
              {s && s.o > 0 && <span className="text-[10px] font-semibold leading-tight" style={{ color: '#FF453A' }}>{short(s.o)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const ADV = '__advances';

function Stats({ data, month, accent }: { data: Data; month: string; accent: string }) {
  const { list, categories, accounts } = data;
  const ui = useBudgetUI(s => s.set);
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [trendCat, setTrendCat] = useState<string>('all');
  const [pickOpen, setPickOpen] = useState(false);
  const [unit, setUnit] = useState<'pct' | 'eur'>('pct');
  const flows = list.filter(m => m.type === kind);
  const advances = kind === 'expense' ? flows.filter(m => m.advance).reduce((a, m) => a + m.amount, 0) : 0;
  const total = flows.reduce((a, m) => a + m.amount, 0);
  const color = kind === 'expense' ? '#FF9F0A' : '#30D158';

  const trend = useMemo(() => {
    const n = getDaysInMonth(parseISO(`${month}-01`));
    const by = new Array(n).fill(0);
    for (const m of flows) if (trendCat === 'all' || m.categoryId === trendCat) by[Number(m.date.slice(8, 10)) - 1] += m.amount;
    return by.map((v, i) => ({ key: String(i + 1), label: String(i + 1).padStart(2, '0'), value: Math.round(v * 100) / 100 }));
  }, [flows, trendCat, month]);

  const byCat = useMemo(() => {
    const m = new Map<string, { v: number; n: number }>();
    // Avances : une part à elles (pas dans leur catégorie), comme sur le tableau de bord
    for (const x of flows) { const k = x.advance ? ADV : x.categoryId ?? 'none'; const e = m.get(k) ?? { v: 0, n: 0 }; e.v += x.amount; e.n++; m.set(k, e); }
    return [...m.entries()].sort((a, b) => b[1].v - a[1].v);
  }, [flows]);

  const byAcc = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of flows) { const k = accountOf(x, accounts) ?? 'none'; m.set(k, (m.get(k) ?? 0) + x.amount); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [flows, accounts]);
  const catOf = (id: string) => categories.find(c => c.id === id);
  const cats = categories.filter(c => c.kind === kind && flows.some(m => m.categoryId === c.id));
  const open = (id: string) => { if (id === ADV) ui({ txList: { title: 'Avances à récupérer', month, advance: true } }); else if (id !== 'none') ui({ category: { id, month } }); };
  // Fixes / variables (réel) : fixes déjà passées, variable du budget, hors budget ; sans les avances
  const today = toLocalDateStr();
  const split = useMemo(() => {
    const ex = list.filter(m => m.type === 'expense' && !m.advance && m.date <= today);
    const sum = (f: (m: typeof ex[number]) => boolean) => ex.filter(f).reduce((a, m) => a + m.amount, 0);
    return [
      { id: 'variable', label: 'Variables', value: sum(m => !m.fixed && !m.offBudget), color: '#0A84FF' },
      { id: 'fixed', label: 'Fixes passées', value: sum(m => !!m.fixed), color: '#8E8E93' },
      { id: 'off', label: 'Hors budget', value: sum(m => !m.fixed && !!m.offBudget), color: '#FF9F0A' },
    ].filter(x => x.value > 0);
  }, [list, today]);

  return (
    <div className="space-y-4">
      <Seg value={kind} options={[['expense', 'Sorties'], ['income', 'Recettes']]} onChange={v => { setKind(v); setTrendCat('all'); }} />

      {/* Tendance : combien, quel jour */}
      <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
        <div className="relative mb-2 flex items-center justify-between">
          <h3 className="text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Tendance</h3>
          <button type="button" onClick={() => setPickOpen(o => !o)} className="flex items-center gap-1 rounded-full px-3 py-1 text-[14px] font-semibold"
            style={{ backgroundColor: `${accent}22`, color: accent }}>
            {trendCat === 'all' ? 'Toutes' : catOf(trendCat)?.name}<ChevronDown size={14} />
          </button>
          {pickOpen && (
            <div className="absolute right-0 top-9 z-10 max-h-72 w-56 overflow-y-auto overscroll-contain rounded-2xl p-1 shadow-xl" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
              {[{ id: 'all', name: 'Toutes' }, ...cats].map(c => (
                <button key={c.id} type="button" onClick={() => { setTrendCat(c.id); setPickOpen(false); }}
                  className="block w-full rounded-xl px-3 py-2.5 text-left text-[15px]" style={{ color: trendCat === c.id ? accent : 'var(--text-primary)', fontWeight: trendCat === c.id ? 700 : 400 }}>{c.name}</button>
              ))}
            </div>
          )}
        </div>
        <LineChart points={trend} color={color} fill={false} markKey={month === toLocalDateStr().slice(0, 7) ? String(Number(toLocalDateStr().slice(8, 10))) : undefined}
          onPick={p => ui({ txList: { title: `Le ${Number(p.key)}`, month, date: `${month}-${p.key.padStart(2, '0')}`, type: kind } })} />
        <p className="mt-1 text-center text-[15px] font-semibold tabular-nums" style={{ color }}>{kind === 'expense' ? 'Toutes les sorties' : 'Recettes'} : {euroShort(total)}{advances > 0 ? ` · dont avances ${euroShort(advances)}` : ''}</p>
      </div>

      {/* Catégories : où part l'argent */}
      <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Catégories</h3>
          <Seg value={unit} options={[['pct', '%'], ['eur', '€']]} onChange={setUnit} />
        </div>
        <Donut mode={unit} slices={byCat.map(([id, e]) => ({ id, value: e.v, color: id === ADV ? '#FF9F0A' : catOf(id)?.color ?? '#8E8E93', label: id === ADV ? 'Avances' : catOf(id)?.name ?? 'Autre' }))} onPick={open} />
      </div>

      {/* Fixes / variables : la part du mois déjà engagée d'office */}
      {kind === 'expense' && split.length > 0 && (
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
          <h3 className="mb-2 text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Fixes et variables</h3>
          <Donut mode={unit} slices={split} onPick={id => ui(id === 'fixed' ? { fixed: month } : { txList: id === 'off' ? { title: 'Hors budget du jour', month, offBudget: true } : { title: 'Variables', month, type: 'expense' } })} />
          <p className="mt-1 text-center text-[12px]" style={{ color: 'var(--text-secondary)' }}>Dépenses réelles, fixes déjà passées seulement, sans les avances</p>
        </div>
      )}

      {/* Par compte : avec quel compte / quelle carte (utile dès 2 comptes) */}
      {byAcc.length > 1 && (
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--bg-card)' }}>
          <h3 className="mb-2 text-[18px] font-bold" style={{ color: 'var(--text-primary)' }}>Par compte</h3>
          <Donut mode={unit} slices={byAcc.map(([id, v], i) => ({ id, value: v, color: ['#0A84FF', '#BF5AF2', '#30D158', '#FF9F0A', '#FF375F', '#64D2FF'][i % 6], label: accounts.find(a => a.id === id)?.name ?? 'Autre' }))}
            onPick={id => ui({ txList: { title: accounts.find(a => a.id === id)?.name ?? 'Compte', month, accountId: id, type: kind } })} />
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {byAcc.map(([id]) => { const a = accounts.find(x => x.id === id); return a ? <span key={id} className="flex items-center gap-1.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}><AccountLogo account={a} size={18} />{a.name}</span> : null; })}
          </div>
        </div>
      )}
    </div>
  );
}
