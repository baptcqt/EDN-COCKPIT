// Le calcul du budget : tout est recalculé à partir des faits (plan + mouvements).
// Le solde saisi dans le plan inclut déjà tout ce qui est daté avant le jour de départ :
// ces mouvements et lignes prévues ne sont donc jamais recomptés.
import { getDaysInMonth } from 'date-fns';
import type { MonthPlan, Movement, PlanLine } from './types';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * before   : daté avant le jour de départ, déjà dans le solde
 * matched  : saisi (un mouvement correspond)
 * late     : date passée, pas saisi → à confirmer (« c'est passé ? »)
 * upcoming : à venir
 */
export type PlannedStatus = 'before' | 'matched' | 'late' | 'upcoming';
export interface PlannedState { line: PlanLine; date: string; status: PlannedStatus; movement?: Movement }

export interface DayPoint { date: string; money: number; projected: boolean }

export interface CategorySpend { spent: number; variable: number; fixed: number; offBudget: number; budget: number; strict: boolean; /** Avances (à se faire rembourser) : hors « spent » */ advance: number }

/** Répartition des dépenses d'une liste par catégorie (avances exclues) : variable / fixe / hors budget */
export function splitByCategory(ms: Movement[], budgets: Record<string, number> = {}, strict: string[] = []): Record<string, CategorySpend> {
  const out: Record<string, CategorySpend> = {};
  const get = (id: string) => (out[id] ??= { spent: 0, variable: 0, fixed: 0, offBudget: 0, budget: budgets[id] || 0, strict: strict.includes(id), advance: 0 });
  for (const id of Object.keys(budgets)) get(id);
  for (const m of ms) {
    if (m.type !== 'expense' || !m.categoryId) continue;
    if (m.advance) { get(m.categoryId).advance += m.amount; continue; }
    const c = get(m.categoryId);
    c.spent += m.amount;
    if (m.fixed) c.fixed += m.amount; else if (m.offBudget) c.offBudget += m.amount; else c.variable += m.amount;
  }
  for (const c of Object.values(out)) { c.spent = r2(c.spent); c.variable = r2(c.variable); c.fixed = r2(c.fixed); c.offBudget = r2(c.offBudget); c.advance = r2(c.advance); }
  return out;
}

export interface MonthResult {
  daysInMonth: number;
  startDate: string;
  /** Jour du mois aujourd'hui (1..n), 0 si le mois n'a pas commencé, n+1 s'il est fini */
  todayIndex: number;
  /** Budget variable du mois, et part qui court depuis le jour de départ */
  variableBudget: number;
  variableBudgetFromStart: number;
  plannedIncome: number;
  plannedFixed: number;
  savingsPlanned: number;
  savingsNow: number;
  baseDaily: number;
  dailyBudget: number;
  reduced: boolean;
  spentToday: number;
  leftToday: number;
  bonus: number;
  variableSpent: number;
  offBudgetSpent: number;
  advances: number;
  incomes: PlannedState[];
  fixed: PlannedState[];
  /** Depuis le jour de départ jusqu'à aujourd'hui (mouvements saisis) */
  incomeSoFar: number;
  expenseSoFar: number;
  expenseSoFarByKind: { variable: number; fixed: number; offBudget: number; advances: number };
  incomeUpcoming: number;
  fixedUpcoming: number;
  /** Reste du budget variable d'ici la fin du mois (aujourd'hui compris) */
  variableLeft: number;
  late: PlannedState[];
  startMoney: number;
  moneyNow: number;
  projectedEnd: number;
  /** Par catégorie : total (hors avances), et sa part variable (comparée au budget), fixe et hors budget */
  byCategory: Record<string, CategorySpend>;
  /** Dépenses fixes saisies depuis le jour de départ (hors avances) */
  fixedSpent: number;
  series: DayPoint[];
  /** Avances pas encore remboursées */
  openAdvances: Movement[];
}

export const dateInMonth = (month: string, day: number) => {
  const n = getDaysInMonth(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1));
  return `${month}-${String(Math.min(Math.max(1, day), n)).padStart(2, '0')}`;
};

/** Une ligne prévue est-elle saisie ? Même catégorie et (même libellé ou montant à ±15 %) */
function match(line: PlanLine, pool: Movement[]) {
  const t = line.title?.trim().toLowerCase();
  return pool.find(m => m.categoryId === line.categoryId &&
    ((t && m.title?.trim().toLowerCase() === t) || Math.abs(m.amount - line.amount) <= line.amount * 0.15));
}

// Le solde réel des comptes, le découvert et les prélèvements de carte viennent des comptes (voir accounts.ts :
// buildLedger, projectAccount). Ici : le budget du mois seulement.
export function computeMonth(plan: MonthPlan, movements: Movement[], today: string): MonthResult {
  const month = plan.month;
  const n = getDaysInMonth(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1));
  const start = plan.startDate && plan.startDate.startsWith(month) ? plan.startDate : `${month}-01`;
  const startDay = Number(start.slice(8, 10));
  const tMonth = today.slice(0, 7);
  const todayIndex = tMonth < month ? 0 : tMonth > month ? n + 1 : Number(today.slice(8, 10));
  const day = (d: string) => Number(d.slice(8, 10));

  const all = movements.filter(m => m.date.startsWith(month) && m.type !== 'transfer');
  const counted = all.filter(m => m.date >= start); // ce qui est avant est déjà dans le solde
  const isVariable = (m: Movement) => m.type === 'expense' && !m.fixed && !m.advance && !m.offBudget;

  // Lignes prévues
  const states = (lines: PlanLine[], pool: Movement[]): PlannedState[] => {
    const left = [...pool];
    return lines.map(line => {
      const date = dateInMonth(month, line.day ?? 1);
      if (date < start) return { line, date, status: 'before' };
      const m = match(line, left);
      if (m) { left.splice(left.indexOf(m), 1); return { line, date, status: 'matched', movement: m }; }
      return { line, date, status: date < today ? 'late' : 'upcoming' };
    });
  };
  const monthNum = Number(month.slice(5, 7));
  const thisMonth = (l: PlanLine) => (!l.month || l.month === monthNum) && (!l.until || month <= l.until); // annuelles : leur mois ; date de fin
  const incomes = states(plan.incomes.filter(thisMonth), all.filter(m => m.type === 'income'));
  const fixed = states(plan.fixed.filter(thisMonth), all.filter(m => m.type === 'expense' && m.fixed));
  const live = (s: PlannedState[]) => s.filter(x => x.status !== 'before');
  const plannedIncome = live(incomes).reduce((a, x) => a + x.line.amount, 0);
  const plannedFixed = live(fixed).reduce((a, x) => a + x.line.amount, 0);

  // Budget variable : l'enveloppe entière couvre la période du jour de début à la fin du mois.
  // Pas de prorata : démarrer le 15 donne toute l'enveloppe pour les 17 jours restants.
  const variableBudget = Object.values(plan.budgets).reduce((a, b) => a + (b || 0), 0);
  const daysFromStart = n - startDay + 1;
  const variableBudgetFromStart = variableBudget;
  const baseDaily = variableBudget / daysFromStart; // rythme de référence sur la période
  const savingsPlanned = plannedIncome - plannedFixed - variableBudget;

  const variable = counted.filter(isVariable);
  const firstDay = Math.max(startDay, 1);
  const elapsed = todayIndex === 0 ? 0 : Math.max(Math.min(todayIndex, n + 1) - firstDay, 0); // jours passés depuis le départ
  const spentBefore = variable.filter(m => day(m.date) < firstDay + elapsed).reduce((a, m) => a + m.amount, 0);
  const inMonth = todayIndex >= 1 && todayIndex <= n && today >= start;
  const spentToday = inMonth ? variable.filter(m => m.date === today).reduce((a, m) => a + m.amount, 0) : 0;
  const variableSpent = variable.reduce((a, m) => a + m.amount, 0);
  const offBudgetSpent = counted.filter(m => m.type === 'expense' && m.offBudget && !m.advance).reduce((a, m) => a + m.amount, 0);
  const advances = counted.filter(m => m.type === 'expense' && m.advance).reduce((a, m) => a + m.amount, 0);

  // Budget du jour glissant : ce qui reste réellement de l'enveloppe ÷ jours restants (aujourd'hui compris).
  // Un jour passé sans dépense n'est pas « consommé » : son argent se répartit sur les jours suivants.
  const remainingDays = Math.max(daysFromStart - elapsed, 1);
  const dailyBudget = Math.max(0, (variableBudget - spentBefore) / remainingDays);
  const reduced = dailyBudget < baseDaily - 0.005; // dépenses passées au-dessus du rythme
  // Avance sur le rythme de référence (info) : ce qui n'a pas été dépensé des jours passés
  const bonus = Math.max(baseDaily * elapsed - spentBefore, 0);
  const leftToday = dailyBudget - spentToday;
  // Épargne : le hors budget du jour se prend sur l'épargne, le dépassement de l'enveloppe aussi
  const overTotal = Math.max(variableSpent - variableBudget, 0);
  const savingsNow = savingsPlanned - overTotal - offBudgetSpent;

  // Argent
  const startMoney = plan.startBalance - Object.values(plan.cardOutstanding).reduce((a, b) => a + (b || 0), 0);
  const soFar = counted.filter(m => m.date <= today);
  const incomeSoFar = soFar.filter(m => m.type === 'income').reduce((a, m) => a + m.amount, 0);
  const expSoFar = soFar.filter(m => m.type === 'expense');
  const sumOf = (ms: Movement[]) => ms.reduce((a, m) => a + m.amount, 0);
  const expenseSoFarByKind = {
    variable: sumOf(expSoFar.filter(isVariable)), fixed: sumOf(expSoFar.filter(m => m.fixed && !m.advance)),
    offBudget: sumOf(expSoFar.filter(m => m.offBudget && !m.advance && !m.fixed)), advances: sumOf(expSoFar.filter(m => m.advance)),
  };
  const expenseSoFar = sumOf(expSoFar);
  const moneyNow = startMoney + incomeSoFar - expenseSoFar;
  const pending = (s: PlannedState[]) => s.filter(x => x.status === 'late' || x.status === 'upcoming');
  const incomeUpcoming = pending(incomes).reduce((a, x) => a + x.line.amount, 0);
  const fixedUpcoming = pending(fixed).reduce((a, x) => a + x.line.amount, 0);
  const futureDays = todayIndex === 0 ? daysFromStart : todayIndex > n ? 0 : Math.max(n - Math.max(todayIndex, startDay - 1), 0);
  const variableLeft = todayIndex > n ? 0 : (inMonth ? Math.max(leftToday, 0) : 0) + dailyBudget * futureDays;
  const projectedEnd = moneyNow + incomeUpcoming - fixedUpcoming - variableLeft;

  const byCategory = splitByCategory(counted, plan.budgets, plan.strict);
  const fixedSpent = sumOf(counted.filter(m => m.type === 'expense' && m.fixed && !m.advance));

  // Courbe : réel jusqu'à aujourd'hui, projection ensuite
  const series: DayPoint[] = [];
  let money = startMoney;
  const lastReal = todayIndex === 0 ? startDay - 1 : Math.min(todayIndex, n);
  for (let d = startDay; d <= n; d++) {
    const ds = dateInMonth(month, d);
    if (d <= lastReal) {
      for (const m of counted) if (m.date === ds) money += m.type === 'income' ? m.amount : -m.amount;
      series.push({ date: ds, money: r2(money), projected: false });
    } else {
      for (const x of incomes) if (x.status === 'upcoming' && x.date === ds) money += x.line.amount;
      for (const x of fixed) if (x.status === 'upcoming' && x.date === ds) money -= x.line.amount;
      if (d === lastReal + 1) {
        // les prévus en retard et le reste d'aujourd'hui tombent le premier jour projeté
        for (const x of incomes) if (x.status === 'late') money += x.line.amount;
        for (const x of fixed) if (x.status === 'late') money -= x.line.amount;
        if (inMonth) money -= Math.max(leftToday, 0);
      }
      money -= dailyBudget;
      series.push({ date: ds, money: r2(money), projected: true });
    }
  }

  // Avances remboursées : liées explicitement, ou recette « Remboursements » du même montant
  const repayments = all.filter(m => m.type === 'income' && (m.reimburses || m.categoryId === 'rembours'));
  const usedRepay = new Set<string>();
  const openAdvances = all.filter(m => m.type === 'expense' && m.advance).filter(a => {
    const r = repayments.find(x => !usedRepay.has(x.id) && (x.reimburses === a.id || (!x.reimburses && Math.abs(x.amount - a.amount) < 0.01)));
    if (r) { usedRepay.add(r.id); return false; }
    return true;
  });

  return {
    openAdvances,
    daysInMonth: n, startDate: start, todayIndex, variableBudget: r2(variableBudget), variableBudgetFromStart: r2(variableBudgetFromStart),
    plannedIncome: r2(plannedIncome), plannedFixed: r2(plannedFixed), savingsPlanned: r2(savingsPlanned), savingsNow: r2(savingsNow),
    baseDaily: r2(baseDaily), dailyBudget: r2(dailyBudget), reduced, spentToday: r2(spentToday), leftToday: r2(leftToday), bonus: r2(bonus),
    variableSpent: r2(variableSpent), offBudgetSpent: r2(offBudgetSpent), advances: r2(advances), incomes, fixed,
    incomeSoFar: r2(incomeSoFar), expenseSoFar: r2(expenseSoFar),
    expenseSoFarByKind: Object.fromEntries(Object.entries(expenseSoFarByKind).map(([k, v]) => [k, r2(v)])) as MonthResult['expenseSoFarByKind'],
    incomeUpcoming: r2(incomeUpcoming), fixedUpcoming: r2(fixedUpcoming), variableLeft: r2(variableLeft),
    late: [...incomes, ...fixed].filter(x => x.status === 'late'),
    startMoney: r2(startMoney), moneyNow: r2(moneyNow), projectedEnd: r2(projectedEnd), byCategory, fixedSpent: r2(fixedSpent), series,
  };
}

/** Totaux réels d'un mois passé, pour l'assistant (« le mois dernier ») */
export function monthTotals(movements: Movement[], month: string) {
  const byCat: Record<string, number> = {};
  const fixedMs: Movement[] = [];
  for (const m of movements) {
    if (!m.date.startsWith(month) || m.type === 'transfer' || m.advance || !m.categoryId) continue;
    if (m.type === 'expense' && m.fixed) fixedMs.push(m);
    else byCat[m.categoryId] = (byCat[m.categoryId] ?? 0) + m.amount;
  }
  return { byCat, fixedMs };
}
