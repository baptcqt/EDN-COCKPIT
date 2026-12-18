// Feuilles ouvertes dans l'onglet Budget (les « poupées russes ») : chaque toucher ouvre un niveau plus précis.
// Les feuilles s'empilent dans l'ordre d'ouverture : la dernière ouverte passe au-dessus, et la fermer
// fait revenir exactement à la précédente (rien n'est fermé en dessous).
import { create } from 'zustand';
import type { Account, Movement } from './types';

/** Filtre d'une liste de transactions */
export interface TxFilter {
  title: string;
  month: string;
  categoryId?: string;
  subcategory?: string | null;
  accountId?: string;
  date?: string;
  type?: Movement['type'];
  advance?: boolean;
  /** Dépenses « hors budget du jour » seulement */
  offBudget?: boolean;
}

type SheetKey = 'category' | 'txList' | 'tx' | 'account' | 'accountEdit' | 'addAccount' | 'today' | 'monthInfo' | 'netWorth' | 'fixed';
const SHEETS: SheetKey[] = ['category', 'txList', 'tx', 'account', 'accountEdit', 'addAccount', 'today', 'monthInfo', 'netWorth', 'fixed'];

interface UIState {
  category: { id: string; month: string } | null;
  txList: TxFilter | null;
  tx: Movement | null;
  account: string | null;
  accountEdit: { account?: Account; kind?: Account['kind'] } | null;
  addAccount: boolean;
  today: boolean;
  monthInfo: string | null;
  netWorth: boolean;
  /** Dépenses fixes du mois (AAAA-MM) */
  fixed: string | null;
  /** Ordre d'ouverture des feuilles (la dernière est au-dessus) */
  order: SheetKey[];
  set: (p: Partial<Omit<UIState, 'set' | 'order'>>) => void;
}

export const useBudgetUI = create<UIState>(set => ({
  category: null, txList: null, tx: null, account: null, accountEdit: null, addAccount: false, today: false, monthInfo: null, netWorth: false, fixed: null,
  order: [],
  set: p => set(s => {
    let order = [...s.order];
    for (const k of SHEETS) {
      if (!(k in p)) continue;
      const v = p[k as keyof typeof p];
      order = order.filter(x => x !== k);
      if (v) order.push(k);
    }
    return { ...p, order };
  }),
}));

/** Plan (z-index) d'une feuille : au-dessus de celles ouvertes avant elle */
export const useSheetZ = (k: SheetKey, base = 50) => useBudgetUI(s => {
  const i = s.order.indexOf(k);
  return base + (i < 0 ? 0 : i * 3);
});
