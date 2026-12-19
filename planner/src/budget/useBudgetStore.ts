// Données du Budget : enregistrées sur l'appareil et synchronisées avec le code de synchro.
// Chaque élément (mouvement, catégories, cartes…) porte sa date de modification : la plus récente gagne.
import { backupBeforeSync } from '@/lib/desktopBackup';
import { primeKeyboard } from '@/lib/keyboard';
import { create } from 'zustand';
import { generateId } from '@/lib/dateUtils';
import type { Account, Card, Category, MonthPlan, Movement, SyncItem } from './types';
import { cardsFromAccounts } from './accounts';
import { DEFAULT_CATEGORIES, MERCHANT_PRESETS } from './defaults';

const LS_KEY = 'planneros:budget';
type Items = Record<string, SyncItem>;

interface Persisted { items: Items; dirty: string[]; lastSync: number | null }

function load(): Persisted {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null') as Persisted | null;
    if (raw && raw.items) return { items: raw.items, dirty: raw.dirty ?? [], lastSync: raw.lastSync ?? null };
  } catch { /* stockage indisponible ou abîmé */ }
  return { items: {}, dirty: [], lastSync: null };
}

function save(p: Persisted) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(p)); } catch { /* plein ou indisponible */ }
}

interface BudgetState extends Persisted {
  syncing: boolean;
  syncError: string | null;
  /** Clé d'un mouvement à ouvrir (feuille d'ajout / modification) */
  editor: { movement?: Movement; type?: Movement['type']; prefill?: Partial<Movement> } | null;
  openEditor: (e: BudgetState['editor']) => void;
  put: (key: string, data: unknown) => void;
  remove: (key: string) => void;
  saveMovement: (m: Omit<Movement, 'id' | 'createdAt'> & Partial<Pick<Movement, 'id' | 'createdAt'>>) => Movement;
  deleteMovement: (id: string) => void;
  saveCategories: (cats: Category[]) => void;
  saveCards: (cards: Card[]) => void;
  saveAccounts: (accounts: Account[]) => void;
  savePlan: (plan: MonthPlan) => void;
  rememberMerchant: (title: string, categoryId: string, subcategory?: string | null) => void;
  sync: (code: string) => Promise<void>;
  /**
   * Efface tout le budget (opérations, comptes et cartes, plans, catégories, commerçants appris).
   * Avec la synchro : chaque élément devient « supprimé » (et sera envoyé), pour que les autres
   * appareils et le serveur s'effacent aussi au lieu de tout renvoyer. Sans synchro : stockage vidé.
   */
  resetAll: (synced: boolean) => void;
}

const persist = (s: Pick<BudgetState, 'items' | 'dirty' | 'lastSync'>) => save({ items: s.items, dirty: s.dirty, lastSync: s.lastSync });

export const useBudgetStore = create<BudgetState>((set, get) => ({
  ...load(),
  syncing: false,
  syncError: null,
  editor: null,
  openEditor: (editor) => {
    // Nouveau mouvement : clavier ouvert dès le toucher (le montant prend le relais à l'ouverture)
    if (editor && !editor.movement && !editor.prefill) primeKeyboard('decimal');
    set({ editor });
  },

  put: (key, data) => {
    const items = { ...get().items, [key]: { updatedAt: Date.now(), data } };
    const dirty = [...new Set([...get().dirty, key])];
    set({ items, dirty });
    persist({ ...get(), items, dirty });
  },
  remove: (key) => {
    const items = { ...get().items, [key]: { updatedAt: Date.now(), deleted: true } };
    const dirty = [...new Set([...get().dirty, key])];
    set({ items, dirty });
    persist({ ...get(), items, dirty });
  },

  saveMovement: (m) => {
    const movement: Movement = { ...m, id: m.id ?? generateId(), createdAt: m.createdAt ?? Date.now() } as Movement;
    get().put(`mv:${movement.id}`, movement);
    return movement;
  },
  deleteMovement: (id) => get().remove(`mv:${id}`),
  saveCategories: (cats) => get().put('cfg:categories', cats),
  saveCards: (cards) => get().put('cfg:cards', cards),
  saveAccounts: (accounts) => get().put('cfg:accounts', accounts),
  savePlan: (plan) => get().put(`plan:${plan.month}`, plan),
  rememberMerchant: (title, categoryId, subcategory) => {
    const k = merchantKey(title);
    if (!k) return;
    const map = { ...(get().items['cfg:merchants']?.data as Record<string, [string, string | null]> | undefined) };
    map[k] = [categoryId, subcategory ?? null];
    get().put('cfg:merchants', map);
  },

  resetAll: (synced) => {
    const now = Date.now();
    const keys = Object.keys(get().items);
    const items: Items = synced ? Object.fromEntries(keys.map(k => [k, { updatedAt: now, deleted: true }])) : {};
    const dirty = synced ? keys : [];
    const lastSync = synced ? get().lastSync : null;
    set({ items, dirty, lastSync, editor: null, syncError: null });
    persist({ items, dirty, lastSync });
    try {
      for (const k of Object.keys(localStorage)) if (UI_KEYS.test(k)) localStorage.removeItem(k);
    } catch { /* stockage indisponible */ }
  },

  sync: async (code) => {
    if (get().syncing) return;
    set({ syncing: true });
    const sent = get().dirty;
    const changes = Object.fromEntries(sent.map(k => [k, get().items[k]]).filter(([, v]) => v));
    try {
      await backupBeforeSync(); // version bureau : copie locale avant l'échange
      const res = await fetch('/planner-api/budget/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, changes }),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: Items; error?: string };
      if (!res.ok || !data.items) throw new Error(data.error ?? `Erreur ${res.status}`);
      // Fusion : pour chaque élément, la version la plus récente gagne
      const local = get().items;
      const items: Items = { ...local };
      for (const [k, remote] of Object.entries(data.items)) {
        if (!local[k] || remote.updatedAt >= local[k].updatedAt) items[k] = remote;
      }
      // Ce qui a été modifié pendant l'envoi reste à envoyer
      const dirty = get().dirty.filter(k => !sent.includes(k) || (data.items![k]?.updatedAt ?? 0) < (items[k]?.updatedAt ?? 0));
      const lastSync = Date.now();
      set({ items, dirty, lastSync, syncing: false, syncError: null });
      persist({ items, dirty, lastSync });
    } catch (e) {
      set({ syncing: false, syncError: e instanceof Error ? e.message : 'Synchro impossible' });
    }
  },
}));

/** Préférences d'affichage du Budget gardées à part (vue, replis, calendrier, assistant déjà ouvert…) */
const UI_KEYS = /^planneros:budget-(wizard:|view$|folded$|cal-open$|hide-amounts$)/;

export function merchantKey(title: string) {
  return title.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 40);
}

// ——— Lecture ———

export function selectMovements(items: Items): Movement[] {
  const out: Movement[] = [];
  for (const [k, v] of Object.entries(items)) if (k.startsWith('mv:') && !v.deleted && v.data) out.push(v.data as Movement);
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export function selectCategories(items: Items): Category[] {
  const v = items['cfg:categories'];
  if (!v || v.deleted || !Array.isArray(v.data)) return DEFAULT_CATEGORIES;
  // Les catégories ajoutées à l'app après coup apparaissent aussi chez ceux qui ont déjà personnalisé les leurs
  const mine = v.data as Category[];
  const missing = DEFAULT_CATEGORIES.filter(d => !mine.some(c => c.id === d.id));
  if (!missing.length) return mine;
  const out = [...mine];
  for (const d of missing) {
    const i = DEFAULT_CATEGORIES.indexOf(d);
    const after = DEFAULT_CATEGORIES.slice(0, i).reverse().find(p => out.some(c => c.id === p.id));
    out.splice(after ? out.findIndex(c => c.id === after.id) + 1 : out.length, 0, d);
  }
  return out;
}

export function selectCards(items: Items): Card[] {
  // Depuis la v2, les cartes sont des comptes (avec leur jour de débit)
  const acc = items['cfg:accounts'];
  if (acc && !acc.deleted && Array.isArray(acc.data)) return cardsFromAccounts(acc.data as Account[]);
  const v = items['cfg:cards'];
  return v && !v.deleted && Array.isArray(v.data) ? (v.data as Card[]) : [];
}

/** Catégorie proposée pour un libellé : d'abord ce que l'utilisateur a déjà choisi, sinon le pré-classement */
export function guessCategory(items: Items, title: string): [string, string | null] | null {
  const k = merchantKey(title);
  if (!k) return null;
  const learned = items['cfg:merchants']?.data as Record<string, [string, string | null]> | undefined;
  if (learned?.[k]) return learned[k];
  const preset = MERCHANT_PRESETS.find(([rx]) => rx.test(k));
  return preset ? [preset[1], preset[2] ?? null] : null;
}

export function selectPlan(items: Items, month: string): MonthPlan | null {
  const v = items[`plan:${month}`];
  return v && !v.deleted && v.data ? (v.data as MonthPlan) : null;
}

/** Dernier plan validé avant ce mois (pour pré-remplir l'assistant) */
export function selectPreviousPlan(items: Items, month: string): MonthPlan | null {
  const keys = Object.keys(items).filter(k => k.startsWith('plan:') && k.slice(5) < month && !items[k].deleted).sort();
  return keys.length ? (items[keys[keys.length - 1]].data as MonthPlan) : null;
}

/** Avances pas encore remboursées (liées explicitement, ou recette « Remboursements » du même montant) */
export function selectOpenAdvances(items: Items, exceptRepaymentId?: string): Movement[] {
  const ms = selectMovements(items);
  const repay = ms.filter(m => m.type === 'income' && m.id !== exceptRepaymentId && (m.reimburses || m.categoryId === 'rembours'));
  const used = new Set<string>();
  return ms.filter(m => m.type === 'expense' && m.advance).filter(a => {
    const r = repay.find(x => !used.has(x.id) && (x.reimburses === a.id || (!x.reimburses && Math.abs(x.amount - a.amount) < 0.01)));
    if (r) { used.add(r.id); return false; }
    return true;
  });
}
