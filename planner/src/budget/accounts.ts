// Comptes (courant, épargne, espèces, cartes, investissement) et leur solde, recalculés à partir des faits.
// - Avant la v2, il n'y avait qu'un solde (celui du plan du mois) et des cartes : on en déduit des comptes
//   tant que l'utilisateur n'a rien modifié (rien n'est réécrit, les anciennes données restent intactes).
// - Une carte à débit immédiat : chaque achat sort tout de suite du compte débité.
// - Une carte à débit différé : les achats s'accumulent (montant dû), puis sont prélevés au jour du débit.
import { addDays, addMonths, format, getDaysInMonth, parseISO } from 'date-fns';
import type { Account, AccountKind, Card, MonthPlan, Movement, SyncItem } from './types';
import type { MonthResult } from './compute';

type Items = Record<string, SyncItem>;

export const KIND_LABEL: Record<AccountKind, string> = {
  checking: 'Compte courant', savings: 'Épargne', cash: 'Espèces', card: 'Carte', invest: 'Investissement',
};
export const KIND_GROUP: Record<AccountKind, string> = {
  checking: 'Comptes courants', savings: 'Épargne', cash: 'Espèces', card: 'Cartes', invest: 'Investissement',
};
export const KIND_ORDER: AccountKind[] = ['checking', 'card', 'savings', 'cash', 'invest'];

const r2 = (n: number) => Math.round(n * 100) / 100;
export const MAIN_ID = 'acc-main';

function latestPlan(items: Items): MonthPlan | null {
  const keys = Object.keys(items).filter(k => k.startsWith('plan:') && !items[k].deleted && items[k].data).sort();
  const now = format(new Date(), 'yyyy-MM');
  const past = keys.filter(k => k.slice(5) <= now);
  const k = past[past.length - 1] ?? keys[0];
  return k ? (items[k].data as MonthPlan) : null;
}

/** Comptes de l'utilisateur ; sans comptes enregistrés, on les déduit du plan et des cartes d'avant */
export function selectAccounts(items: Items): Account[] {
  const v = items['cfg:accounts'];
  if (v && !v.deleted && Array.isArray(v.data)) return v.data as Account[];
  const plan = latestPlan(items);
  const cardsV = items['cfg:cards'];
  const cards = cardsV && !cardsV.deleted && Array.isArray(cardsV.data) ? (cardsV.data as Card[]) : [];
  const firstMv = Object.entries(items).filter(([k, x]) => k.startsWith('mv:') && !x.deleted && x.data)
    .map(([, x]) => (x.data as Movement).date).sort()[0];
  const startDate = plan ? (plan.startDate && plan.startDate.startsWith(plan.month) ? plan.startDate : `${plan.month}-01`) : firstMv ?? format(new Date(), 'yyyy-MM-dd');
  const main: Account = {
    id: MAIN_ID, name: 'Compte courant', kind: 'checking', bank: null, startBalance: plan?.startBalance ?? 0, startDate,
    limit: plan?.overdraft ?? null, isDefault: !cards.length,
  };
  return [main, ...cards.map((c, i): Account => ({
    id: c.id, name: c.name || 'Carte', kind: 'card', bank: null, deferred: c.deferred, debitDay: c.debitDay,
    payFrom: MAIN_ID, startBalance: c.deferred ? -(plan?.cardOutstanding?.[c.id] ?? 0) : 0, startDate, isDefault: i === 0,
  }))];
}

/** Cartes au format d'avant (pour le calcul du budget du mois) */
export function cardsFromAccounts(accounts: Account[]): Card[] {
  return accounts.filter(a => a.kind === 'card' && !a.hidden).map(a => ({ id: a.id, name: a.name, deferred: !!a.deferred, debitDay: a.debitDay }));
}

export const defaultAccount = (accounts: Account[]) =>
  accounts.find(a => a.isDefault && !a.hidden) ?? accounts.find(a => a.kind === 'checking' && !a.hidden) ?? accounts.find(a => !a.hidden) ?? null;
/** Compte courant principal : c'est lui qui reçoit les recettes et paie les fixes du plan */
export const mainChecking = (accounts: Account[]) =>
  accounts.find(a => a.kind === 'checking' && !a.hidden) ?? accounts.find(a => a.kind === 'checking') ?? accounts[0] ?? null;

/** Compte d'une opération (les anciennes n'ont qu'une carte, ou rien) */
export function accountOf(m: Movement, accounts: Account[]): string | null {
  const id = m.accountId ?? (m.type === 'expense' ? m.cardId : null);
  if (id && accounts.some(a => a.id === id)) return id;
  // Compte supprimé : l'opération n'est rattachée à aucun compte (jamais déplacée sur un autre)
  if (m.accountId) return null;
  // Avant la v2 : « Virement / espèces » (cardId null) = le compte courant
  if (m.type === 'expense' && m.cardId === null && !m.accountId) return mainChecking(accounts)?.id ?? null;
  return (m.type === 'expense' ? defaultAccount(accounts) : mainChecking(accounts))?.id ?? null;
}

/** Jour de débit d'une carte pour un mois AAAA-MM */
const debitDate = (month: string, day: number | 'last') => {
  const n = getDaysInMonth(parseISO(`${month}-01`));
  return `${month}-${String(day === 'last' ? n : Math.min(day, n)).padStart(2, '0')}`;
};

export interface LedgerEvent { date: string; account: string; delta: number; movement?: Movement; kind: 'movement' | 'debit' | 'adjust' | 'transfer'; /** Prélèvement : la carte concernée */ cardId?: string }
export interface Ledger {
  events: LedgerEvent[];
  balance: (accountId: string, upTo?: string) => number;
  /** Prochain prélèvement des cartes à débit différé */
  nextDebits: { card: Account; date: string; amount: number; payFrom: string | null }[];
}

/** Toutes les opérations, ramenées en mouvements d'argent par compte (débits de carte compris) */
export function buildLedger(accounts: Account[], movements: Movement[], today: string): Ledger {
  const byId = new Map(accounts.map(a => [a.id, a]));
  const events: LedgerEvent[] = [];
  const push = (date: string, account: string | null | undefined, delta: number, kind: LedgerEvent['kind'], movement?: Movement) => {
    const a = account ? byId.get(account) : null;
    if (!a || date < a.startDate || !delta) return;
    events.push({ date, account: a.id, delta, kind, movement });
  };
  for (const m of movements) {
    if (m.adjustDelta != null) { push(m.date, m.accountId, m.adjustDelta, 'adjust', m); continue; }
    if (m.type === 'transfer') {
      if (m.accountId && m.toAccountId) { push(m.date, m.accountId, -m.amount, 'transfer', m); push(m.date, m.toAccountId, m.amount, 'transfer', m); }
      continue;
    }
    const id = accountOf(m, accounts);
    const a = id ? byId.get(id) : null;
    if (!a) continue;
    if (m.type === 'income') { push(m.date, a.id, m.amount, 'movement', m); continue; }
    // Dépense : une carte immédiate débite le compte relié, une carte différée accumule le dû
    if (a.kind === 'card' && !a.deferred && a.payFrom) push(m.date, a.payFrom, -m.amount, 'movement', m);
    else push(m.date, a.id, -m.amount, 'movement', m);
  }
  // Débits des cartes différées, mois par mois depuis leur départ
  const nextDebits: Ledger['nextDebits'] = [];
  for (const c of accounts.filter(a => a.kind === 'card' && a.deferred && a.debitDay)) {
    let month = c.startDate.slice(0, 7);
    let owed = -c.startBalance;
    const cardEvents = events.filter(e => e.account === c.id).sort((x, y) => x.date.localeCompare(y.date));
    let i = 0;
    for (let guard = 0; guard < 240; guard++) {
      const d = debitDate(month, c.debitDay!);
      if (d > c.startDate) {
        // Prélèvement en début de mois (jour ≤ 15) : les achats du mois précédent ; sinon ceux d'avant le jour du débit
        const cut = c.debitDay !== 'last' && c.debitDay! <= 15 ? `${month}-01` : d;
        while (i < cardEvents.length && cardEvents[i].date < cut) owed -= cardEvents[i++].delta;
        if (d > today) { if (owed > 0.005) nextDebits.push({ card: c, date: d, amount: r2(owed), payFrom: c.payFrom ?? null }); break; }
        if (owed > 0.005) {
          events.push({ date: d, account: c.id, delta: owed, kind: 'debit', cardId: c.id });
          if (c.payFrom && byId.has(c.payFrom) && d >= byId.get(c.payFrom)!.startDate) events.push({ date: d, account: c.payFrom, delta: -owed, kind: 'debit', cardId: c.id });
        }
        owed = 0;
      }
      month = format(addMonths(parseISO(`${month}-01`), 1), 'yyyy-MM');
    }
  }
  events.sort((x, y) => x.date.localeCompare(y.date));
  return {
    events, nextDebits,
    balance: (accountId, upTo = today) => {
      const a = byId.get(accountId);
      if (!a) return 0;
      return r2(a.startBalance + events.reduce((s, e) => (e.account === accountId && e.date <= upTo ? s + e.delta : s), 0));
    },
  };
}

export interface Totals { have: number; owe: number; net: number }
export function totals(accounts: Account[], ledger: Ledger, upTo?: string): Totals {
  let have = 0, owe = 0;
  for (const a of accounts.filter(x => !x.hidden)) {
    const b = ledger.balance(a.id, upTo);
    if (b >= 0) have += b; else owe += b;
  }
  return { have: r2(have), owe: r2(owe), net: r2(have + owe) };
}

export interface MonthPoint { month: string; value: number; projected: boolean }

/**
 * Solde de fin de mois : les mois passés (réel), le mois en cours (aujourd'hui), puis 3 mois prévus.
 * `monthly(mois, k)` donne la variation prévue du mois k (1 = mois prochain).
 */
export function monthSeries(
  select: (upTo: string) => number, firstDate: string, today: string,
  forecast?: { endOfThisMonth: number; monthly: (month: string, k: number) => number } | null, past = 12, ahead = 3,
): MonthPoint[] {
  const out: MonthPoint[] = [];
  const thisMonth = today.slice(0, 7);
  const first = firstDate.slice(0, 7);
  for (let k = past - 1; k >= 0; k--) {
    const m = format(addMonths(parseISO(`${thisMonth}-01`), -k), 'yyyy-MM');
    if (m < first) continue;
    const end = m === thisMonth ? today : debitDate(m, 'last');
    out.push({ month: m, value: select(end), projected: false });
  }
  if (forecast) {
    let v = forecast.endOfThisMonth;
    for (let k = 0; k <= ahead; k++) {
      const m = format(addMonths(parseISO(`${thisMonth}-01`), k), 'yyyy-MM');
      if (k > 0) v += forecast.monthly(m, k);
      out.push({ month: m, value: r2(v), projected: true });
    }
  }
  return out;
}

/** Ce qui va arriver sur un compte (prévu dans le budget, prélèvements de carte) */
export interface Upcoming { key: string; date: string; label: string; amount: number; kind: 'income' | 'fixed' | 'debit'; categoryId?: string; cardId?: string }

/**
 * Compte réellement touché par une ligne du plan : celui choisi (une carte immédiate → son compte débité),
 * sinon le compte courant principal. Une carte différée reste la carte (le prélèvement suit).
 */
export function lineAccount(l: { accountId?: string | null }, accounts: Account[]): string | null {
  const a = l.accountId ? accounts.find(x => x.id === l.accountId && !x.hidden) : null;
  if (!a) return mainChecking(accounts)?.id ?? null;
  if (a.kind === 'card' && !a.deferred) return a.payFrom ?? mainChecking(accounts)?.id ?? null;
  return a.id;
}

/** Compte qui paie les dépenses courantes (null : carte différée, l'argent part au prélèvement) */
export function spendingAccount(accounts: Account[]): { payer: string | null; deferredCard: Account | null } {
  const def = defaultAccount(accounts);
  if (!def) return { payer: null, deferredCard: null };
  if (def.kind === 'card') return def.deferred ? { payer: null, deferredCard: def } : { payer: def.payFrom ?? null, deferredCard: null };
  return { payer: def.id, deferredCard: null };
}

export interface Projection {
  /** À venir sur ce compte (prévus du budget, prélèvements) */
  lines: Upcoming[];
  /** Solde prévu chaque jour d'aujourd'hui à la fin du mois */
  points: { date: string; value: number }[];
  end: number;
  low: { date: string; amount: number } | null;
  /** Premier jour sous le découvert autorisé (ou sous 0 sans découvert) */
  overdraftFrom: string | null;
  /** Dépassement au point le plus bas */
  gap: number;
  /** Le budget du mois en cours est pris en compte (compte courant principal) */
  withBudget: boolean;
  /** Solde réel aujourd'hui (avant tout prévu) */
  nowBalance: number;
  /** Découvert autorisé comparé (0 si aucun) */
  limit: number;
  /** Déjà sous la limite avec le solde réel (pas seulement en prévision) */
  overdrawnNow: boolean;
  /** Budget du jour retiré chaque jour de la prévision (0 si ce compte ne paie pas les dépenses courantes) */
  perDay: number;
  /** Première recette prévue après le point bas (ce qui fait remonter le solde) */
  recovery: Upcoming | null;
}

/**
 * Solde prévu d'un compte jusqu'à la fin du mois, à partir de son solde réel (une seule source : le ledger) :
 * + recettes et − fixes prévues (compte courant principal), − prélèvements de carte, − budget du jour restant
 * si ce compte paie les dépenses courantes.
 */
export function projectAccount(a: Account, accounts: Account[], ledger: Ledger, res: MonthResult | null, today: string): Projection {
  const month = today.slice(0, 7);
  const n = getDaysInMonth(parseISO(`${month}-01`));
  const inMonth = !!res && res.todayIndex >= 1 && res.todayIndex <= res.daysInMonth;
  const isMain = mainChecking(accounts)?.id === a.id;
  const lines: Upcoming[] = [];
  if (inMonth) {
    // Chaque ligne prévue va sur son compte (par défaut le compte courant principal)
    const mine = (l: { accountId?: string | null }) => lineAccount(l, accounts) === a.id;
    for (const x of res!.incomes) if ((x.status === 'upcoming' || x.status === 'late') && mine(x.line)) lines.push({ key: x.line.id, date: x.date, label: x.line.title ?? '', amount: x.line.amount, kind: 'income', categoryId: x.line.categoryId });
    for (const x of res!.fixed) if ((x.status === 'upcoming' || x.status === 'late') && mine(x.line)) lines.push({ key: x.line.id, date: x.date, label: x.line.title ?? '', amount: -x.line.amount, kind: 'fixed', categoryId: x.line.categoryId });
  }
  for (const d of ledger.nextDebits) {
    if (d.card.id === a.id) lines.push({ key: `d${d.card.id}`, date: d.date, label: 'Prélèvement', amount: -d.amount, kind: 'debit', cardId: d.card.id });
    else if (d.payFrom === a.id && d.date.slice(0, 7) === month) lines.push({ key: `d${d.card.id}`, date: d.date, label: d.card.name, amount: -d.amount, kind: 'debit', cardId: d.card.id });
  }
  lines.sort((x, y) => x.date.localeCompare(y.date));
  const spends = inMonth && spendingAccount(accounts).payer === a.id;
  const limit = a.kind === 'card' ? 0 : a.limit ?? 0;
  let bal = ledger.balance(a.id, today);
  const points: Projection['points'] = [];
  let low: Projection['low'] = null;
  let overdraftFrom: string | null = null;
  for (let day = Number(today.slice(8, 10)); day <= n; day++) {
    const ds = `${month}-${String(day).padStart(2, '0')}`;
    // Les prévus en retard (« c'est passé ? ») comptent aujourd'hui
    for (const l of lines) if ((l.date < today ? today : l.date) === ds) bal += l.amount;
    if (spends) bal -= ds === today ? Math.max(res!.leftToday, 0) : res!.dailyBudget;
    const v = r2(bal);
    points.push({ date: ds, value: v });
    if (!low || v < low.amount) low = { date: ds, amount: v };
    if (!overdraftFrom && a.kind !== 'card' && v < -limit - 0.005) overdraftFrom = ds;
  }
  const gap = overdraftFrom && low ? r2(Math.max(0, -(low.amount + limit))) : 0;
  const nowBalance = ledger.balance(a.id, today);
  const recovery = low ? lines.find(l => l.amount > 0 && l.date > low!.date) ?? null : null;
  return {
    lines, points, end: r2(bal), low, overdraftFrom, gap, withBudget: isMain && inMonth,
    nowBalance, limit, overdrawnNow: a.kind !== 'card' && nowBalance < -limit - 0.005, perDay: spends ? res!.dailyBudget : 0, recovery,
  };
}

/**
 * Variation prévue d'un mois futur pour le compte courant principal : recettes − fixes du plan (lignes
 * annuelles seulement leur mois) − budget variable payé depuis ce compte − prélèvements de carte connus.
 */
export function monthlyForecast(a: Account, accounts: Account[], ledger: Ledger, plan: MonthPlan, variableBudget: number, variableLeftThisMonth = 0) {
  const { payer, deferredCard } = spendingAccount(accounts);
  return (month: string, k: number) => {
    const mn = Number(month.slice(5, 7));
    // Lignes de ce compte, ou d'une carte différée prélevée sur lui
    const here = (l: { accountId?: string | null }) => {
      const id = lineAccount(l, accounts);
      return id === a.id || accounts.some(c => c.id === id && c.kind === 'card' && c.payFrom === a.id);
    };
    const on = (l: { month?: number; until?: string; accountId?: string | null }) => (!l.month || l.month === mn) && (!l.until || month <= l.until) && here(l);
    const income = plan.incomes.filter(on).reduce((s, l) => s + l.amount, 0);
    const fixed = plan.fixed.filter(on).reduce((s, l) => s + l.amount, 0);
    const known = ledger.nextDebits.filter(d => d.payFrom === a.id && d.date.slice(0, 7) === month).reduce((s, d) => s + d.amount, 0);
    // Carte différée : les dépenses d'un mois partent le mois suivant (le 1er mois, c'est le prélèvement connu)
    const variable = payer === a.id ? variableBudget : deferredCard?.payFrom === a.id ? (k >= 2 ? variableBudget : variableLeftThisMonth) : 0;
    return r2(income - fixed - variable - known);
  };
}

/**
 * « Mon solde au matin du <date> était de X » (ou maintenant, si la date est aujourd'hui) : comment l'enregistrer, et le solde qui en découle aujourd'hui.
 * - date ≤ début du compte : le compte repart de cette date avec ce solde (toutes les opérations depuis
 *   comptent ; les ajustements précédents de ce compte, faits sans elles, sont retirés) ;
 * - date après le début : un ajustement daté de ce jour corrige l'écart avec le solde calculé la veille au soir.
 */
export function planBalanceAt(a: Account, accounts: Account[], movements: Movement[], date: string, real: number, today: string) {
  if (date >= today) {
    // Maintenant : l'écart avec le solde actuel (opérations d'aujourd'hui comprises)
    const L = buildLedger(accounts, movements, today);
    const delta = r2(real - L.balance(a.id, today));
    return { mode: 'adjust' as const, nextAccounts: accounts, removed: [] as string[], delta, date: today, todayBalance: real };
  }
  if (date <= a.startDate) {
    const nextAccounts = accounts.map(x => (x.id === a.id ? { ...x, startDate: date, startBalance: real } : x));
    const removed = movements.filter(m => m.adjustDelta != null && m.accountId === a.id).map(m => m.id);
    const kept = movements.filter(m => !removed.includes(m.id));
    return { mode: 'restart' as const, nextAccounts, removed, delta: 0, date, todayBalance: buildLedger(nextAccounts, kept, today).balance(a.id, today) };
  }
  const L = buildLedger(accounts, movements, today);
  const eve = format(addDays(parseISO(date), -1), 'yyyy-MM-dd');
  const delta = r2(real - L.balance(a.id, eve));
  return { mode: 'adjust' as const, nextAccounts: accounts, removed: [] as string[], delta, date, todayBalance: r2(L.balance(a.id, today) + delta) };
}
