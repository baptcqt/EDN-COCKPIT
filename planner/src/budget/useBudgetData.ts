// Toutes les données calculées de l'onglet Budget pour un mois, partagées par les vues et les feuilles.
import { useEffect, useMemo, useState } from 'react';
import { useBudgetStore, selectCategories, selectMovements, selectPlan, selectOpenAdvances } from './useBudgetStore';
import { buildLedger, mainChecking, projectAccount, selectAccounts } from './accounts';
import { computeMonth } from './compute';
import { toLocalDateStr } from '@/lib/dateUtils';
import type { MonthPlan } from './types';

/** Date du jour, mise à jour au passage de minuit (app restée ouverte) et au retour sur l'app */
function useToday() {
  const [today, setToday] = useState(toLocalDateStr);
  useEffect(() => {
    const check = () => setToday(t => (t === toLocalDateStr() ? t : toLocalDateStr()));
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check); };
  }, []);
  return today;
}

export function useBudgetData(month: string) {
  const items = useBudgetStore(s => s.items);
  const today = useToday();
  return useMemo(() => {
    const categories = selectCategories(items);
    const accounts = selectAccounts(items);
    const all = selectMovements(items);
    const list = all.filter(m => m.date.startsWith(month) && m.adjustDelta == null);
    // Le budget d'une catégorie masquée ne compte plus (ni dans le total, ni dans le budget du jour)
    const hidden = new Set(categories.filter(c => c.hidden).map(c => c.id));
    const effective = (p: MonthPlan | null): MonthPlan | null => p && {
      ...p, budgets: Object.fromEntries(Object.entries(p.budgets).filter(([id]) => !hidden.has(id))), strict: p.strict.filter(id => !hidden.has(id)),
    };
    const plan = effective(selectPlan(items, month));
    const res = plan ? computeMonth(plan, all, today) : null;
    // Mois en cours (pour le solde prévu et le découvert, quel que soit le mois affiché)
    const thisMonth = today.slice(0, 7);
    const planNow = month === thisMonth ? plan : effective(selectPlan(items, thisMonth));
    const resNow = month === thisMonth ? res : planNow ? computeMonth(planNow, all, today) : null;
    const ledger = buildLedger(accounts, all, today);
    const main = mainChecking(accounts);
    const mainProj = main ? projectAccount(main, accounts, ledger, resNow, today) : null;
    const openAdvances = selectOpenAdvances(items);
    // Versé sur l'épargne ce mois-ci : virements vers un compte d'épargne ou d'investissement (moins les retraits)
    const saving = new Set(accounts.filter(a => a.kind === 'savings' || a.kind === 'invest').map(a => a.id));
    const savedThisMonth = Math.round(list.filter(m => m.type === 'transfer').reduce((s, m) =>
      s + (m.toAccountId && saving.has(m.toAccountId) && !saving.has(m.accountId ?? '') ? m.amount : 0)
        - (m.accountId && saving.has(m.accountId) && !saving.has(m.toAccountId ?? '') ? m.amount : 0), 0) * 100) / 100;
    return { items, today, categories, accounts, all, list, plan, res, planNow, resNow, ledger, main, mainProj, openAdvances, savedThisMonth };
  }, [items, month, today]);
}
