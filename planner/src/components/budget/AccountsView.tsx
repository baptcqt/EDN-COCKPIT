// Vue 2 — Comptes : ce que j'ai, ce que je dois, et mes comptes (logos), regroupés par type.
import { useState } from 'react';
import { ChevronDown, Eye, EyeOff, LineChart as LineIcon, Plus } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { KIND_GROUP, KIND_ORDER, totals } from '@/budget/accounts';
import { useBudgetUI } from '@/budget/useBudgetUI';
import { euroShort } from '@/budget/format';
import { useHaptics } from '@/hooks/useHaptics';
import type { useBudgetData } from '@/budget/useBudgetData';
import type { Account } from '@/budget/types';
import { AccountLogo } from './parts';

type Data = ReturnType<typeof useBudgetData>;
const HIDE_KEY = 'planneros:budget-hide-amounts';
const FOLD_KEY = 'planneros:budget-folded';

export const useHideAmounts = () => {
  const [hide, setHide] = useState(() => { try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } });
  const toggle = () => setHide(h => { try { localStorage.setItem(HIDE_KEY, h ? '0' : '1'); } catch { /* */ } return !h; });
  return [hide, toggle] as const;
};

export function AccountsView({ data, accent }: { data: Data; accent: string }) {
  const { accounts, ledger, main, mainProj } = data;
  const ui = useBudgetUI(s => s.set);
  const { vibrateLight } = useHaptics();
  const [hide, toggleHide] = useHideAmounts();
  const [folded, setFolded] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]'); } catch { return []; } });
  const fold = (k: string) => setFolded(f => { const n = f.includes(k) ? f.filter(x => x !== k) : [...f, k]; try { localStorage.setItem(FOLD_KEY, JSON.stringify(n)); } catch { /* */ } return n; });
  const t = totals(accounts, ledger);
  const money = (n: number) => (hide ? '••••' : euroShort(n));
  const visible = accounts.filter(a => !a.hidden);

  // Ce qui arrive bientôt sur un compte (prélèvement de carte, découvert)
  const upcomingOf = (a: Account): { label: string; amount: number; date: string; danger?: boolean } | null => {
    // Carte : son prélèvement est déjà indiqué sur le compte courant qui la paie
    if (a.kind === 'card') return null;
    if (a.kind === 'checking') {
      const d = ledger.nextDebits.filter(x => x.payFrom === a.id).sort((x, y) => x.date.localeCompare(y.date))[0];
      if (mainProj?.overdraftFrom && mainProj.gap >= 1 && a.id === main?.id) return { label: 'Découvert', amount: mainProj.low?.amount ?? -mainProj.gap, date: mainProj.low?.date ?? mainProj.overdraftFrom, danger: true };
      return d ? { label: d.card.name, amount: -d.amount, date: d.date } : null;
    }
    return null;
  };
  const level = (a: Account) => {
    const b = ledger.balance(a.id);
    if (a.kind === 'checking' && b < 0) return a.limit ? -b / a.limit : 2;
    if (a.kind === 'card' && a.limit) return -Math.min(b, 0) / a.limit;
    return 0;
  };

  return (
    <div className="space-y-5 px-4 pb-32 pt-2">
      <div className="relative overflow-hidden rounded-3xl p-5 text-white" style={{ background: `linear-gradient(135deg, ${accent}, ${accent}B3)` }}>
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => { vibrateLight(); toggleHide(); }} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20" aria-label={hide ? 'Afficher les montants' : 'Masquer les montants'}>
            {hide ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
          <span className="text-[16px] font-semibold opacity-90">Patrimoine net</span>
          <button type="button" onClick={() => ui({ netWorth: true })} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20" aria-label="Évolution">
            <LineIcon size={19} />
          </button>
        </div>
        <p className="mt-2 text-center text-[40px] font-bold leading-tight tabular-nums">{money(t.net)}</p>
        <div className="mt-3 grid grid-cols-2 text-center">
          <button type="button" onClick={() => ui({ netWorth: true })}>
            <span className="block text-[14px] opacity-85">Ce que j'ai</span>
            <span className="block text-[19px] font-bold tabular-nums">{money(t.have)}</span>
          </button>
          <button type="button" onClick={() => ui({ netWorth: true })}>
            <span className="block text-[14px] opacity-85">Ce que je dois</span>
            <span className="block text-[19px] font-bold tabular-nums">{money(Math.abs(t.owe))}</span>
          </button>
        </div>
      </div>

      {KIND_ORDER.map(kind => {
        const list = visible.filter(a => a.kind === kind);
        if (!list.length) return null;
        const sum = list.reduce((s, a) => s + ledger.balance(a.id), 0);
        const open = !folded.includes(kind);
        return (
          <section key={kind}>
            <button type="button" onClick={() => fold(kind)} className="mb-2 flex w-full items-center justify-between px-1">
              <span className="text-[17px] font-bold" style={{ color: 'var(--text-primary)' }}>{KIND_GROUP[kind]}</span>
              <span className="flex items-center gap-1.5 text-[16px] font-semibold tabular-nums" style={{ color: sum < 0 ? '#FF453A' : 'var(--text-secondary)' }}>
                {money(sum)}<ChevronDown size={17} style={{ transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform .2s' }} />
              </span>
            </button>
            {open && (
              <div className="grid grid-cols-2 gap-3">
                {list.map(a => {
                  const b = ledger.balance(a.id);
                  const up = upcomingOf(a);
                  const lv = level(a);
                  return (
                    <div key={a.id} className="rounded-2xl p-3.5" style={{ backgroundColor: 'var(--bg-card)', border: lv > 1 ? '1.5px solid #FF453A' : lv >= 0.8 ? '1.5px solid #FF9F0A' : '1.5px solid transparent' }}>
                      <button type="button" onClick={() => { vibrateLight(); ui({ account: a.id }); }} className="block w-full text-left">
                        <AccountLogo account={a} size={38} />
                        <span className="mt-2 block truncate text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{a.name}</span>
                        <span className="block truncate whitespace-nowrap text-[22px] font-bold tabular-nums" style={{ color: b < 0 ? '#FF453A' : 'var(--text-primary)' }}>{money(b)}</span>
                      </button>
                      {up && (
                        <button type="button" onClick={() => { vibrateLight(); ui({ account: a.id }); }}
                          className="mt-2 block w-full rounded-xl px-2.5 py-1.5 text-left"
                          style={{ backgroundColor: up.danger ? '#FF453A26' : `${accent}1F` }}>
                          <span className="block whitespace-nowrap text-[12px] font-semibold" style={{ color: up.danger ? '#FF453A' : accent }}>{up.danger ? 'Point bas ' : ''}{format(parseISO(up.date), 'd MMM', { locale: fr })}</span>
                          <span className="block truncate whitespace-nowrap text-[15px] font-bold tabular-nums" style={{ color: up.danger ? '#FF453A' : 'var(--text-primary)' }}>{hide ? '••' : euroShort(up.amount)}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {accounts.some(a => a.hidden) && (
        <section>
          <button type="button" onClick={() => fold('hidden')} className="mb-2 flex w-full items-center justify-between px-1">
            <span className="text-[17px] font-bold" style={{ color: 'var(--text-secondary)' }}>Comptes masqués ({accounts.filter(a => a.hidden).length})</span>
            <ChevronDown size={17} style={{ color: 'var(--text-secondary)', transform: folded.includes('hidden') ? 'none' : 'rotate(-90deg)', transition: 'transform .2s' }} />
          </button>
          {folded.includes('hidden') && (
            <div className="overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-card)' }}>
              {accounts.filter(a => a.hidden).map((a, i) => (
                <button key={a.id} type="button" onClick={() => { vibrateLight(); ui({ account: a.id }); }} className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                  style={{ borderTop: i ? '1px solid var(--border-subtle)' : 'none' }}>
                  <span className="opacity-50"><AccountLogo account={a} size={32} /></span>
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold" style={{ color: 'var(--text-secondary)' }}>{a.name}</span>
                  <span className="rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>Masqué</span>
                  <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>{money(ledger.balance(a.id))}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <button type="button" onClick={() => { vibrateLight(); ui({ addAccount: true }); }}
        className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-[16px] font-semibold"
        style={{ border: `1.5px dashed ${accent}88`, color: accent }}>
        <Plus size={19} /> Ajouter un compte
      </button>
    </div>
  );
}
