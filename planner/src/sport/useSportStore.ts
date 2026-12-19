// Séances Hevy/Garmin et planning sport côté appareil : copie locale + état de connexion.
import { create } from 'zustand';
import { db } from '@/lib/db';
import { callHevy, mergeWatch, type HealthDay, type HevyTemplate, type HevyWorkout, type StoredWorkout } from './hevy';
import { DEFAULT_GLANCE, emptyPlan, type SportPlan } from './plan';
import { LEGACY_TILES, tileById } from './glance';

const CONNECTED_KEY = 'planneros:hevy:connected';
const GARMIN_KEY = 'planneros:garmin:connected';
const PLAN_KEY = 'planneros:sport:plan';
const TPL_KEY = 'planneros:hevy:templates';
const EXTRA_KEY = 'planneros:garmin:extras';

function readJson<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}

interface Extras { watch: HevyWorkout[]; health: Record<string, HealthDay>; report: Record<string, string> | null }

/** Tuiles par défaut ajoutées une fois (sommeil, km courus) */
function withDefaults(stored: Partial<SportPlan>): SportPlan {
  const plan: SportPlan = { ...emptyPlan(), ...stored };
  if (!stored.glance) return { ...plan, glanceV: 4 };
  if ((stored.glanceV ?? 0) >= 4) return plan;
  if ((stored.glanceV ?? 0) === 3) return { ...plan, glance: addSleepTiles(stored.glance), glanceV: 4 };
  // Nouveau catalogue : les 3 tuiles de base deviennent des tuiles comme les autres
  const old = stored.glance.map(id => LEGACY_TILES[id] ?? id).filter(id => tileById(id));
  const base = DEFAULT_GLANCE.slice(0, 3);
  return { ...plan, glance: addSleepTiles([...base, ...old.filter(id => !base.includes(id))]), glanceV: 4 };
}

/** Nouvelles tuiles sommeil (nuit dernière, coucher) : ajoutées une fois, juste avant « Sommeil » */
function addSleepTiles(list: string[]) {
  const add = ['sleepLastNight', 'bedtime'].filter(id => !list.includes(id));
  if (!add.length) return list;
  const at = list.indexOf('sleepAvg');
  return at < 0 ? [...list, ...add] : [...list.slice(0, at), add[0], list[at], ...add.slice(1), ...list.slice(at + 1)];
}

export interface SyncSource { at: number | null; healthAt?: number | null; error: string | null; tried: number }
const SRC_KEY = 'planneros:sport:sources';

export interface SportMessage { id: string; at: number; text: string; exerciseKey: string; read: boolean }
const MSG_KEY = 'planneros:sport:messages';
const SEEN_KEY = 'planneros:sport:seen';

interface SportState {
  /** Séances avec les données de montre rattachées */
  workouts: HevyWorkout[];
  raw: HevyWorkout[];
  watch: HevyWorkout[];
  health: Record<string, HealthDay>;
  garminReport: Record<string, string> | null;
  templates: Record<string, HevyTemplate>;
  plan: SportPlan;
  connected: boolean;
  garminConnected: boolean;
  syncing: boolean;
  lastPulledAt: number | null;
  error: string | null;
  focusDate: string | null;
  messages: SportMessage[];
  /** Dernière synchro réussie et dernière erreur, par source */
  sources: { hevy?: SyncSource; garmin?: SyncSource };
  /** Séances déjà analysées pour les messages de progrès (null = jamais) */
  seen: string[] | null;
  addMessages: (msgs: SportMessage[], seen: string[]) => void;
  markRead: () => void;
  clearMessages: () => void;
  load: () => Promise<void>;
  replaceAll: (workouts: HevyWorkout[], templates?: Record<string, HevyTemplate>, extras?: Partial<Extras>) => Promise<void>;
  setConnected: (v: boolean) => void;
  setGarminConnected: (v: boolean) => void;
  pull: (code: string) => Promise<number>;
  updatePlan: (patch: Partial<SportPlan>, code: string | null) => void;
  mergePlan: (remote: unknown) => void;
  setFocusDate: (d: string | null) => void;
  /** Ajoute ou modifie une activité faite à la main */
  saveManual: (w: HevyWorkout, code: string | null) => void;
  /** Formulaire « Ajouter une activité » ouvert (w = activité à modifier, null = nouvelle) */
  activityForm: { w: HevyWorkout | null } | null;
  openActivityForm: (w: HevyWorkout | null) => void;
  closeActivityForm: () => void;
  deleteManual: (id: string, code: string | null) => void;
}

/** Séances Hevy (avec la montre) + activités Garmin + activités ajoutées à la main */
const combine = (raw: HevyWorkout[], watch: HevyWorkout[], plan: SportPlan) => {
  const merged = mergeWatch(raw, watch);
  if (!plan.manual?.length) return merged;
  return [...merged, ...plan.manual].sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
};

const extras0 = readJson<Extras>(EXTRA_KEY, { watch: [], health: {}, report: null });

export const useSportStore = create<SportState>((set, get) => ({
  workouts: [],
  raw: [],
  watch: extras0.watch,
  health: extras0.health,
  garminReport: extras0.report,
  templates: readJson(TPL_KEY, {}),
  plan: withDefaults(readJson<Partial<SportPlan>>(PLAN_KEY, {})),
  connected: localStorage.getItem(CONNECTED_KEY) === '1',
  garminConnected: localStorage.getItem(GARMIN_KEY) === '1',
  syncing: false,
  lastPulledAt: null,
  error: null,
  focusDate: null,
  activityForm: null,
  messages: readJson<SportMessage[]>(MSG_KEY, []),
  sources: readJson<SportState['sources']>(SRC_KEY, {}),
  seen: readJson<string[] | null>(SEEN_KEY, null),

  addMessages: (msgs, seen) => {
    const messages = [...msgs, ...get().messages].slice(0, 100);
    localStorage.setItem(MSG_KEY, JSON.stringify(messages));
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    set({ messages, seen });
  },
  markRead: () => {
    const messages = get().messages.map(m => ({ ...m, read: true }));
    localStorage.setItem(MSG_KEY, JSON.stringify(messages));
    set({ messages });
  },
  clearMessages: () => {
    localStorage.setItem(MSG_KEY, '[]');
    set({ messages: [] });
  },

  load: async () => {
    const raw = (await db.workouts.toArray()) as HevyWorkout[];
    set({ raw, workouts: combine(raw, get().watch, get().plan) });
  },

  replaceAll: async (workouts, templates, extras) => {
    await db.transaction('rw', db.workouts, async () => {
      await db.workouts.clear();
      await db.workouts.bulkPut(workouts as StoredWorkout[]);
    });
    if (templates) localStorage.setItem(TPL_KEY, JSON.stringify(templates));
    const ex: Extras = {
      watch: extras?.watch ?? get().watch,
      health: extras?.health ?? get().health,
      report: extras?.report !== undefined ? extras.report : get().garminReport,
    };
    localStorage.setItem(EXTRA_KEY, JSON.stringify(ex));
    set(s => ({
      raw: workouts, watch: ex.watch, health: ex.health, garminReport: ex.report,
      workouts: combine(workouts, ex.watch, s.plan), templates: templates ?? s.templates,
    }));
  },

  setConnected: (v) => {
    if (v) localStorage.setItem(CONNECTED_KEY, '1');
    else localStorage.removeItem(CONNECTED_KEY);
    set({ connected: v });
  },

  setGarminConnected: (v) => {
    if (v) localStorage.setItem(GARMIN_KEY, '1');
    else localStorage.removeItem(GARMIN_KEY);
    set({ garminConnected: v });
  },

  pull: async (code) => {
    if (get().syncing) return 0;
    set({ syncing: true, error: null });
    try {
      const r = await callHevy(code, 'pull');
      if (r.plan) get().mergePlan(r.plan);
      get().setConnected(!!r.connected);
      get().setGarminConnected(!!r.garmin);
      await get().replaceAll(r.workouts ?? [], r.templates, r.garmin
        ? { watch: r.garminWatch ?? [], health: r.health ?? {}, report: r.garminReport ?? null }
        : { watch: [], health: {}, report: null });
      // Une erreur ne remplace pas l'heure de la dernière synchro réussie
      const prev = get().sources;
      const next = (old: SyncSource | undefined, src: { at: number; healthAt?: number | null; error: string | null } | null | undefined) =>
        src ? { at: src.error ? old?.at ?? null : src.at, healthAt: src.healthAt ?? old?.healthAt ?? null, error: src.error, tried: Date.now() } : undefined;
      const sources = { hevy: next(prev.hevy, r.sources?.hevy), garmin: next(prev.garmin, r.sources?.garmin) };
      localStorage.setItem(SRC_KEY, JSON.stringify(sources));
      set({ syncing: false, lastPulledAt: Date.now(), error: r.error ?? null, sources });
      return r.changed ?? 0;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Synchro impossible';
      const offline = !navigator.onLine ? 'Pas de connexion internet' : msg;
      const mark = (o?: SyncSource) => (o ? { ...o, error: offline, tried: Date.now() } : undefined);
      set(s => ({ syncing: false, error: offline, sources: { hevy: mark(s.sources.hevy), garmin: mark(s.sources.garmin) } }));
      return 0;
    }
  },

  updatePlan: (patch, code) => {
    const plan: SportPlan = { ...get().plan, ...patch, updatedAt: Date.now() };
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    set(s => ({ plan, workouts: combine(s.raw, s.watch, plan) }));
    if (code) void callHevy(code, 'plan-save', undefined, plan).catch(() => undefined);
  },

  mergePlan: (remote) => {
    if (!remote || typeof remote !== 'object') return;
    const r = remote as SportPlan;
    if ((r.updatedAt ?? 0) <= get().plan.updatedAt) return;
    const plan = withDefaults(r);
    localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
    set(s => ({ plan, workouts: combine(s.raw, s.watch, plan) }));
  },

  setFocusDate: (d) => set({ focusDate: d }),

  openActivityForm: (w) => set({ activityForm: { w } }),
  closeActivityForm: () => set({ activityForm: null }),
  saveManual: (w, code) => {
    const list = get().plan.manual ?? [];
    const manual = list.some(x => x.id === w.id) ? list.map(x => (x.id === w.id ? w : x)) : [...list, w];
    get().updatePlan({ manual }, code);
  },
  deleteManual: (id, code) => {
    get().updatePlan({ manual: (get().plan.manual ?? []).filter(x => x.id !== id) }, code);
  },
}));
