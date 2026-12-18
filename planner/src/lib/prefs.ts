// Préférences partagées entre appareils avec le code de synchro :
// - cfg:feeds : abonnements aux calendriers .ics (iCloud, Google…)
// - ev:<id>   : choix sur un événement importé (masqué, icône, fait, TGV Max confirmé)
// Chaque élément porte sa date de modification : la plus récente gagne (comme le Budget).
import { backupBeforeSync } from '@/lib/desktopBackup';
import { create } from 'zustand';
import type { CalendarFeed } from '@/types';

interface SyncItem<T = unknown> { updatedAt: number; deleted?: boolean; data?: T }
type Items = Record<string, SyncItem>;

export interface EventOverride {
  hidden?: boolean;
  icon?: string;
  /** Dates (AAAA-MM-JJ) où l'événement a été coché fait */
  done?: boolean;
  confirmed?: boolean;
  /** Pour la liste des événements masqués */
  title?: string;
  date?: string;
  feedId?: string;
}

const LS_KEY = 'planneros:prefs';
/** Dernier code de synchro avec lequel on a envoyé : un nouveau code renvoie tout */
const CODE_KEY = 'planneros:prefs:code';
const load = (): { items: Items; dirty: string[] } => {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null');
    if (v?.items) return { items: v.items, dirty: v.dirty ?? [] };
  } catch { /* ignore */ }
  return { items: {}, dirty: [] };
};

interface PrefsState {
  items: Items;
  dirty: string[];
  code: string | null;
  setCode: (code: string | null) => void;
  put: (key: string, data: unknown, at?: number) => void;
  sync: () => Promise<void>;
}

let timer = 0;

export const usePrefs = create<PrefsState>((set, get) => ({
  ...load(),
  code: null,
  setCode: (code) => {
    if (code === get().code) return;
    set({ code });
    if (!code) return;
    // Nouveau code (ou première fois) : l'espace de synchro est peut-être vide, on y renvoie tout
    let last: string | null = null;
    try { last = localStorage.getItem(CODE_KEY); } catch { /* ignore */ }
    if (last === code) return;
    // Les réglages sont chiffrés avec le code : avec un nouveau code, on les rechiffrera (voir settingsSync)
    const items = Object.fromEntries(Object.entries(get().items).filter(([k]) => !k.startsWith('set:')));
    const dirty = Object.keys(items);
    set({ items, dirty });
    try {
      localStorage.setItem(CODE_KEY, code);
      localStorage.setItem(LS_KEY, JSON.stringify({ items: get().items, dirty }));
    } catch { /* ignore */ }
  },
  put: (key, data, at) => {
    const items = { ...get().items, [key]: { updatedAt: at ?? Date.now(), data } };
    const dirty = [...new Set([...get().dirty, key])];
    set({ items, dirty });
    try { localStorage.setItem(LS_KEY, JSON.stringify({ items, dirty })); } catch { /* ignore */ }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void get().sync(), 1500);
  },
  sync: async () => {
    const code = get().code;
    if (!code) return;
    const sent = get().dirty;
    const changes = Object.fromEntries(sent.map(k => [k, get().items[k]]).filter(([, v]) => v));
    try {
      await backupBeforeSync(); // version bureau : copie locale avant l'échange
      const res = await fetch('/planner-api/budget/sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, changes, scope: 'prefs' }),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: Items };
      if (!res.ok || !data.items) return;
      const local = get().items;
      const items: Items = { ...local };
      for (const [k, remote] of Object.entries(data.items)) if (!local[k] || remote.updatedAt >= local[k].updatedAt) items[k] = remote;
      const dirty = get().dirty.filter(k => !sent.includes(k) || (data.items![k]?.updatedAt ?? 0) < (items[k]?.updatedAt ?? 0));
      set({ items, dirty });
      try { localStorage.setItem(LS_KEY, JSON.stringify({ items, dirty })); } catch { /* ignore */ }
    } catch { /* hors ligne : on réessaiera */ }
  },
}));

export const getFeeds = (): { feeds: CalendarFeed[]; updatedAt: number } | null => {
  const v = usePrefs.getState().items['cfg:feeds'];
  return v && !v.deleted && Array.isArray(v.data) ? { feeds: v.data as CalendarFeed[], updatedAt: v.updatedAt } : null;
};

export const getOverride = (id: string): EventOverride => (usePrefs.getState().items[`ev:${id}`]?.data as EventOverride) ?? {};

export const setOverride = (id: string, patch: EventOverride) => {
  usePrefs.getState().put(`ev:${id}`, { ...getOverride(id), ...patch });
};

export const hiddenEvents = (items: Items) =>
  Object.entries(items)
    .filter(([k, v]) => k.startsWith('ev:') && (v.data as EventOverride | undefined)?.hidden)
    .map(([k, v]) => ({ id: k.slice(3), ...(v.data as EventOverride) }))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
