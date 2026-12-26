// État central en mémoire (source de vérité = fichiers JSON du serveur) + règles métier.
import { api } from './api.js';
import { schedule } from './schedule.js';
import { workedOn, dayKey } from './worktime.js';

export const state = {
  tasks: { schemaVersion: 2, tasks: [], itemInfo: {} },
  errors: { schemaVersion: 2, errors: [], imports: [] },
  sessions: { schemaVersion: 2, sessions: [], running: null },
  settings: {},
  undo: [] // pile d'annulation des validations « Terminé » (mémoire seulement)
};

// Types génériques : la source (Hippocampus, EDNi, Collège…) est réglable à part.
// ---- Types de tâche (modifiables dans Réglages) ------------------------
// Forme = type de tâche ; couleur = source. KINDS est reconstruit depuis settings.taskTypes.
export const SHAPES = {
  circle: 'Rond', square: 'Carré', diamond: 'Losange', hexagon: 'Hexagone',
  triangle: 'Triangle', pill: 'Pilule', star: 'Étoile', pentagon: 'Pentagone'
};
export const DEFAULT_TYPES = [
  { id: 'apprentissage', label: 'Apprentissage', short: 'AP', shape: 'square', pages: true, score: false, sources: ['Collège', 'UNES', 'EDN'] },
  { id: 'qcm', label: 'QCM', short: 'Q', shape: 'circle', pages: false, score: true, sources: ['Hippocampus', 'EDNi', 'UNES', 'EDN', 'Collège'] },
  { id: 'lca', label: 'LCA', short: 'LCA', shape: 'diamond', pages: false, score: true, sources: [] },
  { id: 'masterclass', label: 'Masterclass', short: 'MC', shape: 'hexagon', pages: false, score: true, sources: [] },
  { id: 'autre', label: 'Autre', short: '•', shape: 'triangle', pages: false, score: false, sources: [] }
];
export const SOURCE_PALETTE = ['#64d2ff', '#bf5af2', '#ff9f0a', '#ff375f', '#30d158', '#ffd60a', '#5e5ce6', '#ac8e68', '#ff6482', '#66d4cf'];
export const DEFAULT_SOURCE_COLORS = { Hippocampus: '#64d2ff', EDNi: '#bf5af2', UNES: '#ff9f0a', EDN: '#ff375f', 'Collège': '#30d158' };
export const NO_SOURCE_COLOR = '#8e8e93';

export const KINDS = {};
export function refreshKinds() {
  const list = state.settings?.taskTypes?.length ? state.settings.taskTypes : DEFAULT_TYPES;
  for (const k of Object.keys(KINDS)) delete KINDS[k];
  for (const t of list) KINDS[t.id] = { label: t.label, short: t.short || t.label.slice(0, 2).toUpperCase(), shape: t.shape || 'circle', pages: !!t.pages, score: !!t.score, sources: t.sources || [] };
}
// Sources autorisées pour un type (aucune cochée = toutes)
export function sourcesFor(kind) {
  const all = state.settings.sources || [];
  const allowed = KINDS[kind]?.sources || [];
  return allowed.length ? all.filter((s) => allowed.includes(s)) : all;
}
export function sourceColor(src) {
  if (!src) return NO_SOURCE_COLOR;
  return state.settings.sourceColors?.[src] || DEFAULT_SOURCE_COLORS[src] || NO_SOURCE_COLOR;
}
// Première couleur de la palette pas encore prise par une source
export function freeSourceColor(used = Object.values(state.settings.sourceColors || {})) {
  return SOURCE_PALETTE.find((c) => !used.includes(c)) || SOURCE_PALETTE[used.length % SOURCE_PALETTE.length];
}
export function freeShape(used) {
  return Object.keys(SHAPES).find((s) => !used.includes(s)) || 'circle';
}

export const COLORS = {
  vert: { label: 'Vert : référence exclusive', short: 'Vert', css: 'var(--c-vert)' },
  orange: { label: 'Orange : référence croisée', short: 'Orange', css: 'var(--c-orange)' },
  jaune: { label: 'Jaune : relecture prioritaire', short: 'Jaune', css: 'var(--c-jaune)' },
  gris: { label: 'Gris : écarté', short: 'Gris', css: 'var(--c-gris)' },
  '': { label: 'Sans code', short: '-', css: 'var(--c-none)' }
};

export const STATUTS = { nouvelle: 'Nouvelle', relue: 'Relue', recidive: 'Récidive', consolidee: 'Consolidée' };
export const PHASES = { avant: 'Avant le cours', apres: 'Après le cours', espace: 'Espacé' };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// ---- Événements -------------------------------------------------------
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
export function emit(what = 'all') { listeners.forEach((fn) => fn(what)); }

// ---- Chargement / sauvegarde -----------------------------------------
export async function loadAll() {
  const s = await api.state();
  state.tasks = s.tasks;
  state.tasks.itemInfo ||= {};
  state.errors = s.errors;
  state.sessions = s.sessions;
  state.settings = s.settings;
  refreshKinds();
}
export const saveTasks = () => api.save('tasks', state.tasks);
export const saveErrors = () => api.save('errors', state.errors);
export const saveSessions = () => api.save('sessions', state.sessions);
export async function saveSettings(patch) {
  state.settings = await api.post('/api/settings', patch);
  refreshKinds();
  emit('settings');
}

// ---- Tâches ------------------------------------------------------------
export const tasks = () => state.tasks.tasks;
export const activeIndex = () => tasks().findIndex((t) => t.status !== 'done');
export const activeTask = () => tasks()[activeIndex()] || null;
export const workedToday = () => workedOn(dayKey(new Date()), state.sessions.sessions, [...tasks(), ...parked()]);

export function taskTitle(p) {
  const what = p.stepLabel || p.label || KINDS[p.kind]?.label || 'Tâche';
  return [what, p.source, p.item ? `Item ${p.item}` : p.chapter].filter(Boolean).join(' · ');
}

export function newTask(p = {}) {
  const kind = KINDS[p.kind] ? p.kind : 'autre';
  return {
    id: uid(),
    title: p.title || taskTitle({ ...p, kind }),
    kind,
    source: p.source || '',
    item: p.item || '',
    chapter: p.chapter || '',
    matiere: p.matiere || '',
    color: p.color || '',
    rank: p.rank || '',
    coeff2: !!p.coeff2,
    pages: p.pages ?? null,
    importance: p.importance || 'auto',
    loopId: p.loopId || null,
    step: p.step ?? null,
    stepLabel: p.stepLabel || '',
    tplStep: p.tplStep || null,
    gap: Number(p.gap) || 0,
    recurringId: p.recurringId || null,
    tourId: p.tourId || null,
    baseId: p.baseId || null,
    loopSkip: p.loopSkip || [],
    status: 'todo',
    timeMs: 0,
    createdAt: new Date().toISOString(),
    doneAt: null,
    result: null,
    sessionId: null
  };
}

// Boucle d'un item d'après la boucle définie dans les Réglages.
// gap = nombre de tâches entre cette étape et la précédente (0 = enchaînée directement).
export function buildItemLoop(p, template = state.settings.loopTemplate || []) {
  const loopId = 'L' + uid();
  const steps = template.filter((s) => s.enabled !== false && (!p.skipSteps || !p.skipSteps.includes(s.id)));
  return steps.map((s, i) => newTask({
    kind: s.kind, source: s.source, stepLabel: s.label, tplStep: s.id, gap: i === 0 ? 0 : s.gap,
    item: p.item, chapter: p.chapter, matiere: p.matiere, color: p.color, rank: p.rank, coeff2: p.coeff2,
    pages: KINDS[s.kind]?.pages ? p.pages ?? null : null,
    loopId, step: i, tourId: p.tourId || null,
    // étapes volontairement exclues pour cet item (ex. pas de QCM Hippocampus) : jamais réajoutées
    loopSkip: p.skipSteps || []
  }));
}

/*
 * Aligne les boucles existantes sur la boucle des Réglages (tâches à faire uniquement) :
 * - retire les étapes à faire qui ne sont plus dans la boucle (ou désactivées) ;
 * - ajoute aux boucles non terminées les étapes nouvellement ajoutées à la boucle ;
 * - remet les étapes dans l'ordre de la boucle et reprend leurs écarts.
 * Les tâches déjà faites ne sont jamais touchées.
 */
export function syncLoopsToTemplate(template = state.settings.loopTemplate || []) {
  const enabled = template.filter((x) => x.enabled !== false);
  const pos = new Map(enabled.map((x, i) => [x.id, i]));
  const byLoop = new Map();
  for (const t of tasks()) if (t.loopId) (byLoop.get(t.loopId) || byLoop.set(t.loopId, []).get(t.loopId)).push(t);
  const removeIds = new Set();
  const added = [];
  for (const [loopId, steps] of byLoop) {
    if (steps.every((t) => t.status === 'done')) continue;
    for (const t of steps) if (t.status !== 'done' && t.tplStep && !pos.has(t.tplStep)) removeIds.add(t.id);
    const kept = steps.filter((t) => !removeIds.has(t.id));
    const known = new Set(steps.flatMap((t) => t.loopSkip || []));
    const have = new Set(kept.map((t) => t.tplStep));
    const ref = steps[0];
    for (const x of enabled) {
      if (have.has(x.id) || known.has(x.id)) continue; // étape déjà là, ou volontairement exclue pour cet item
      const n = newTask({
        kind: x.kind, source: x.source, stepLabel: x.label, tplStep: x.id, gap: x.gap,
        item: ref.item, chapter: ref.chapter, matiere: ref.matiere, color: ref.color, rank: ref.rank, coeff2: ref.coeff2,
        pages: KINDS[x.kind]?.pages ? memoFor(ref).pages ?? null : null, loopId, step: 0, tourId: ref.tourId || null, baseId: ref.baseId || null
      });
      kept.push(n);
      added.push(n);
    }
    const skip = [...known];
    kept.forEach((t) => (t.loopSkip = skip));
    kept.sort((a, b) => (pos.get(a.tplStep) ?? 1000 + a.step) - (pos.get(b.tplStep) ?? 1000 + b.step));
    kept.forEach((t, i) => {
      t.step = i;
      if (t.status === 'done') return;
      const tpl = enabled[pos.get(t.tplStep)];
      t.gap = i === 0 ? 0 : tpl ? Number(tpl.gap) || 0 : t.gap;
      if (tpl) { t.kind = tpl.kind; t.source = tpl.source; t.stepLabel = tpl.label; t.title = taskTitle(t); }
    });
  }
  state.tasks.tasks = tasks().filter((t) => !removeIds.has(t.id)).concat(added);
  return { added: added.length, removed: removeIds.size };
}

// Réorganise la file selon les règles (écarts, activités récurrentes). Les tâches faites ne bougent pas.
// Matière du moment = filtre : seules ses tâches défilent (planifiées entre elles) ; celles des autres
// matières attendent derrière, figées dans leur ordre, jusqu'au retour à « Toutes ».
export function reschedule() {
  const mk = (r) => newTask({ kind: r.kind, source: r.source, title: r.label, stepLabel: r.label, recurringId: r.id });
  const f = state.settings.focusMatiere;
  const list = tasks();
  if (f && list.some((t) => t.status !== 'done' && t.matiere === f)) {
    const mine = list.filter((t) => t.status === 'done' || t.matiere === f);
    const rest = list.filter((t) => t.status !== 'done' && t.matiere !== f);
    state.tasks.tasks = [...schedule(mine, state.settings, mk, orderHeads), ...rest];
  } else state.tasks.tasks = schedule(list, state.settings, mk, orderHeads);
  state.tasks.needsSchedule = false;
}
// Ordre de la file mémorisé au choix d'une matière du moment, remis au retour à « Toutes »
export function saveFocusOrder() {
  if (!state.tasks.focusSaved) state.tasks.focusSaved = tasks().filter((t) => t.status !== 'done').map((t) => t.id);
}
export function restoreFocusOrder() {
  const saved = state.tasks.focusSaved;
  delete state.tasks.focusSaved;
  if (!saved) return false;
  const rank = new Map(saved.map((id, i) => [id, i]));
  const list = tasks();
  const todo = list.filter((t) => t.status !== 'done');
  state.tasks.tasks = [...list.filter((t) => t.status === 'done'), ...todo.filter((t) => rank.has(t.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id)), ...todo.filter((t) => !rank.has(t.id))];
  return true;
}

// Ordre des têtes de boucle (items pas encore démarrés) :
// - les ★ passent devant, mais seulement parmi les items de LEUR matière (chaque matière garde ses places) ;
// - « matière du moment » (Progression) : ses items passent devant ceux des autres matières.
function orderHeads(heads) {
  const out = [...heads];
  const byM = new Map();
  heads.forEach((t, i) => (byM.get(t.matiere) || byM.set(t.matiere, []).get(t.matiere)).push(i));
  for (const [m, idx] of byM) {
    const hs = idx.map((i) => heads[i]);
    const sorted = [...hs.filter((t) => isPrioTask(t)), ...hs.filter((t) => !isPrioTask(t))];
    idx.forEach((i, k) => (out[i] = sorted[k]));
  }
  const f = state.settings.focusMatiere;
  if (f && out.some((t) => t.matiere === f)) return [...out.filter((t) => t.matiere === f), ...out.filter((t) => t.matiere !== f)];
  return out;
}

// « Reporter » : la tâche recule de n tâches dans la file. Les étapes suivantes de sa boucle qui se
// retrouveraient avant elle passent après elle (enchaînées si écart 0, sinon à leur écart), dans l'ordre.
export function reportTask(i, n) {
  const list = tasks();
  const t = list[i];
  if (!t || t.status === 'done') return 0;
  list.splice(i, 1);
  // n autres tâches passent devant (les étapes de sa propre boucle ne comptent pas)
  let at = i, passed = 0;
  while (at < list.length && passed < Math.max(1, n)) { if (!(t.loopId && list[at].loopId === t.loopId)) passed++; at++; }
  list.splice(at, 0, t);
  if (t.loopId) {
    const pos = list.indexOf(t);
    const before = list.filter((x, k) => k < pos && x.loopId === t.loopId && x.status !== 'done' && x.step > t.step).sort((a, b) => a.step - b.step);
    if (before.length) {
      const ids = new Set(before.map((x) => x.id));
      state.tasks.tasks = list.filter((x) => !ids.has(x.id));
      const l = tasks();
      let cur = l.indexOf(t);
      for (const x of before) {
        const k = Math.min(l.length, x.gap > 0 ? cur + x.gap : cur + 1);
        l.splice(k, 0, x);
        cur = k;
      }
    }
  }
  return passed;
}

export const loopTasks = (loopId, list = tasks()) => list.filter((t) => t.loopId === loopId).sort((a, b) => a.step - b.step);

// Dernière étape d'une boucle (dans l'ordre des étapes)
export function isLoopFinale(t, list = tasks()) {
  if (!t.loopId) return false;
  const steps = loopTasks(t.loopId, list);
  return steps[steps.length - 1]?.id === t.id;
}

// Importance : micro (sobre) / key (marquée) / major (jalon : fermeture de boucle)
export function importance(t, list = tasks()) {
  if (t.importance && t.importance !== 'auto') return t.importance;
  if (isLoopFinale(t, list)) return 'major';
  if ((t.loopId && t.gap > 0) || ['lca', 'masterclass'].includes(t.kind)) return 'key';
  return 'micro';
}

// Nombre de tâches validées après une tâche terminée
export function doneSince(task) {
  if (!task?.doneAt) return null;
  return tasks().filter((t) => t.status === 'done' && t.doneAt > task.doneAt).length;
}

// Phase d'un QCM, reconnue automatiquement : avant le cours / juste après / espacé
export function detectPhase(t) {
  if (!t.item || !KINDS[t.kind]?.score) return null;
  const learned = tasks().filter((x) => KINDS[x.kind]?.pages && x.item === t.item && x.matiere === t.matiere && x.status === 'done' && x.id !== t.id)
    .sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''))[0];
  if (!learned) return 'avant';
  const n = doneSince(learned);
  return n <= (Number(state.settings.postWindow) || 3) ? 'apres' : 'espace';
}

// ---- Infos mémorisées par item (pré-remplissage des formulaires) ---------
// Item prioritaire (étiquette « Important ») : ses boucles démarrent avant celles des autres items.
// Avec une matière : l'étoile de l'item dans CETTE matière. Sans : étoilé dans au moins une matière.
// ★ d'un chapitre telle qu'appliquée au tour en cours (tourPrio) ; sans tour, celle de la base
function appliedPrio(bm) { return new Set(bm.tourPrio || bm.items.filter((e) => e.prio).map((e) => e.id)); }
export function isPrioTask(t) {
  const bm = (state.tasks.bases || {})[t.matiere];
  return !!(bm && t.baseId && appliedPrio(bm).has(t.baseId));
}
// Affichage : avec une matière, un chapitre étoilé de cet item dans CETTE matière ; sans, dans au moins une matière.
export function isPriority(item, matiere) {
  if (!item) return false;
  const b = state.tasks.bases || {};
  const has = (bm) => { const ap = appliedPrio(bm); return bm.items.some((e) => ap.has(e.id) && (e.items || [e.item]).map(String).includes(String(item))); };
  if (matiere != null) return !!b[matiere] && has(b[matiere]);
  return Object.values(b).some(has);
}

// Réordonne les items non commencés (liste d'ids d'items) : leurs tâches gardent les mêmes places
// dans la file mais dans le nouvel ordre d'items. À suivre de reschedule().
export function reorderItems(order, matiere) {
  const all = tasks();
  const rank = new Map(order.map((x, i) => [String(x), i]));
  const pos = [];
  all.forEach((t, i) => { if (t.status !== 'done' && !t.recurringId && rank.has(String(t.item)) && (matiere == null || t.matiere === matiere)) pos.push(i); });
  const moved = pos.map((i) => all[i]).sort((a, b) => rank.get(String(a.item)) - rank.get(String(b.item)));
  pos.forEach((p, k) => (all[p] = moved[k]));
}

// Catalogue des items EDN (n° → intitulé officiel), base de la vue « Par item »
export const catalog = () => state.tasks.catalog || {};
export const itemName = (item) => (item != null && catalog()[String(item)]) || '';

// Chapitres masqués : leurs tâches à faire (dans cette matière) sont mises de côté dans state.tasks.parked,
// hors de la file. Les tâches déjà faites restent où elles sont.
export const parked = () => (state.tasks.parked ||= []);
export const allTasks = () => [...tasks(), ...parked()];
export function parkEntry(id) {
  const out = tasks().filter((t) => t.status !== 'done' && !t.recurringId && t.baseId === id);
  const ids = new Set(out.map((t) => t.id));
  state.tasks.tasks = tasks().filter((t) => !ids.has(t.id));
  parked().push(...out);
  return out.length;
}
export function unparkEntry(id) {
  const back = parked().filter((t) => t.baseId === id);
  state.tasks.parked = parked().filter((t) => !back.includes(t));
  tasks().push(...back);
  return back.length;
}

// ---- Bases de matière et tours ---------------------------------------------
// state.tasks.bases[matière] = { items: [entrée], tourId, tourPrio }
// Une entrée = un CHAPITRE de la matière : { id, item (n° principal), items (tous ses n°), chapter, color, prio, hidden, part? }
// Un chapitre peut couvrir plusieurs items, et un item peut avoir plusieurs chapitres dans une matière.
// Ses tâches portent baseId = id de l'entrée ; t.item = son n° principal (statistiques par item).
// L'ordre de items = l'ordre de la matière. Un tour = les boucles de tous ses chapitres non masqués,
// toutes marquées du même tourId (interne, jamais affiché). Les tâches faites restent toujours.
export const bases = () => (state.tasks.bases ||= {});
export const base = (m) => (bases()[m] ||= { items: [], tourId: null });
export const baseEntry = (m, id) => base(m).items.find((x) => x.id === id);
export const baseEntryByItem = (m, item) => base(m).items.find((x) => String(x.item) === String(item));
export const entryLabel = (e) => (e.items?.length ? e.items.join(' - ') : (e.item || ''));
export const tourTasks = (m) => { const id = bases()[m]?.tourId; return id ? allTasks().filter((t) => t.tourId === id) : []; };
// Un tour est en cours tant qu'il lui reste une tâche à faire DANS LA FILE ; il se termine tout seul ensuite.
// Les tâches mises de côté (chapitres masqués) ne le retiennent pas. Les tâches faites restent toujours.
export const tourActive = (m) => { const id = bases()[m]?.tourId; return !!id && tasks().some((t) => t.tourId === id && t.status !== 'done'); };
// Chapitre démarré dans le tour en cours (une étape faite ou du temps passé) : sa place suit l'espacement
const entryStarted = (m, id) => tourTasks(m).some((t) => t.baseId === id && (t.status === 'done' || t.timeMs > 0));
const newEntry = (e) => ({ id: 'B' + uid(), item: String(e.items?.[0] ?? e.item ?? ''), items: (e.items || (e.item ? [String(e.item)] : [])).map(String), chapter: e.chapter || '', color: e.color || '', prio: !!e.prio, hidden: !!e.hidden, ...(e.part ? { part: e.part } : {}) });

// Première ouverture en v0.4 : la base de chaque matière est construite à partir des tâches existantes,
// qui deviennent son tour en cours. Rien n'est supprimé. v0.4.3 : chaque entrée reçoit un id (chapitre).
export function ensureBases() {
  if (state.tasks.bases) {
    let fixed = false;
    for (const [m, b] of Object.entries(state.tasks.bases)) {
      for (const e of b.items) {
        if (e.id) continue;
        e.id = 'B' + uid();
        e.items ||= e.item ? [String(e.item)] : [];
        for (const t of allTasks()) if (t.matiere === m && !t.baseId && !t.recurringId && String(t.item) === String(e.item)) t.baseId = e.id;
        fixed = true;
      }
      // ★ appliquées au tour en cours : mémorisées par id de chapitre
      if (b.tourId && (!b.tourPrio || b.tourPrio.some((x) => !String(x).startsWith('B')))) {
        const old = new Set((b.tourPrio || b.items.filter((e) => e.prio).map((e) => e.item)).map(String));
        b.tourPrio = b.items.filter((e) => old.has(String(e.item))).map((e) => e.id);
        fixed = true;
      }
    }
    return fixed;
  }
  const b = (state.tasks.bases = {});
  const list = tasks();
  const seen = new Map();
  [...list, ...parked()].forEach((t, i) => {
    if (!t.item || !t.matiere || t.recurringId) return;
    const k = t.matiere + '\u0000' + t.item;
    const e = seen.get(k) || seen.set(k, { m: t.matiere, item: String(t.item), chapter: t.chapter || '', color: t.color || '', key: Infinity, done: true, hidden: false, tasks: [] }).get(k);
    e.tasks.push(t);
    if (!e.chapter && t.chapter) e.chapter = t.chapter;
    if (t.color) e.color = t.color;
    if (t.status !== 'done') { e.done = false; if (i < list.length) e.key = Math.min(e.key, i); else e.hidden = true; }
  });
  const entries = [...seen.values()].sort((x, y) => (x.done - y.done) || (x.key - y.key) || x.item.localeCompare(y.item, 'fr', { numeric: true }));
  const tours = {};
  for (const e of entries) {
    const bm = (b[e.m] ||= { items: [], tourId: null });
    const ne = newEntry({ item: e.item, chapter: e.chapter, color: e.color, prio: !!state.tasks.itemInfo?.[e.item]?.priority, hidden: e.hidden && e.key === Infinity });
    bm.items.push(ne);
    tours[e.m] ||= 'T' + uid();
    bm.tourId = tours[e.m];
    for (const t of e.tasks) { t.baseId = ne.id; t.tourId = tours[e.m]; }
  }
  for (const bm of Object.values(b)) bm.tourPrio = bm.items.filter((e) => e.prio).map((e) => e.id);
  for (const k of Object.keys(state.tasks.itemInfo || {})) delete state.tasks.itemInfo[k].priority;
  return true;
}

// Import des sommaires des collèges (data/colleges.json) : une seule fois. Ajoute les matières et leurs chapitres
// à la base, sans créer de tâche. Chapitre déjà présent (même n° dans la même matière) : sa couleur est corrigée.
// Gris = masqué au départ. Dans une matière avec un tour en cours, les nouveaux chapitres sont « à appliquer ».
export function importColleges(data) {
  if (!data?.matieres || state.tasks.collegesImport >= data.version) return null;
  const r = { matieres: 0, added: 0, recolored: 0, names: [] };
  for (const mx of data.matieres) {
    const b = base(mx.name);
    r.names.push(mx.name);
    r.matieres++;
    const used = new Set();
    for (const src of mx.entries) {
      const prim = src.items[0];
      const ex = prim != null && b.items.find((e) => !used.has(e.id) && String(e.item) === String(prim) && !e.imported);
      if (ex) {
        used.add(ex.id);
        if (src.items.length > 1) ex.items = src.items.map(String);
        if (src.part) ex.part = src.part;
        if (src.color && ex.color !== src.color) {
          ex.color = src.color;
          for (const t of allTasks()) if (t.baseId === ex.id) t.color = src.color;
          r.recolored++;
        }
        continue;
      }
      const e = newEntry({ ...src, hidden: src.color === 'gris' });
      e.imported = true;
      used.add(e.id);
      b.items.push(e);
      r.added++;
    }
    // ordre de la matière = ordre du fichier, les chapitres qui n'y sont pas restent à la fin
    const pos = new Map([...used].map((id, i) => [id, i]));
    b.items.sort((x, y) => (pos.get(x.id) ?? 1e9) - (pos.get(y.id) ?? 1e9));
    for (const e of b.items) delete e.imported;
  }
  state.tasks.collegesImport = data.version;
  return r;
}

// Réordonne les chapitres pas encore démarrés (liste d'ids d'entrées) : leurs tâches gardent les mêmes places
// dans la file mais dans le nouvel ordre. À suivre de reschedule().
function reorderEntries(order, matiere) {
  const all = tasks();
  const rank = new Map(order.map((x, i) => [x, i]));
  const pos = [];
  all.forEach((t, i) => { if (t.status !== 'done' && !t.recurringId && t.matiere === matiere && rank.has(t.baseId)) pos.push(i); });
  const moved = pos.map((i) => all[i]).sort((a, b) => rank.get(a.baseId) - rank.get(b.baseId));
  pos.forEach((p, k) => (all[p] = moved[k]));
}
// Remet les chapitres pas encore démarrés du tour dans l'ordre de la base (★ gérées par la file)
export function applyBaseOrder(m) {
  reorderEntries(base(m).items.filter((x) => !x.hidden && !entryStarted(m, x.id)).map((x) => x.id), m);
}

// Boucle d'un chapitre de la base, rattachée au tour en cours de la matière
function loopFor(m, e, extra = {}) {
  const loop = buildItemLoop({ item: e.item, chapter: e.chapter, matiere: m, color: e.color, pages: chapterMemo(e.id).pages ?? null, tourId: base(m).tourId, skipSteps: e.skipSteps, ...extra });
  for (const t of loop) t.baseId = e.id;
  return loop;
}

// Têtes de boucle (première tâche à faire d'une boucle sans étape faite) : leurs places dans la file
function headSlots() {
  const list = tasks();
  const started = new Set(list.filter((t) => t.loopId && t.status === 'done').map((t) => t.loopId));
  const seen = new Set();
  const slots = [];
  list.forEach((t, i) => {
    if (t.status === 'done' || !t.loopId || started.has(t.loopId) || seen.has(t.loopId)) return;
    seen.add(t.loopId);
    slots.push(i);
  });
  return slots;
}
// Répartit en tourniquet (un pour un) des groupes de têtes de boucle dans les places des têtes existantes.
// Chaque boucle pas encore démarrée est déplacée en entier (ses étapes restent groupées), puis la file
// replace les étapes espacées (reschedule).
function roundRobin(groups) {
  const list = tasks();
  const slots = headSlots();
  const queue = groups.map((g) => [...g]);
  const out = [];
  while (queue.some((g) => g.length)) for (const g of queue) if (g.length) out.push(g.shift());
  const moving = new Set(out.map((t) => t.loopId));
  const byLoop = new Map();
  for (const t of list) if (moving.has(t.loopId) && t.status !== 'done') (byLoop.get(t.loopId) || byLoop.set(t.loopId, []).get(t.loopId)).push(t);
  const slotAt = new Map(slots.map((p, k) => [p, k]));
  const res = [];
  list.forEach((t, i) => {
    if (slotAt.has(i)) res.push(...(byLoop.get(out[slotAt.get(i)].loopId) || []));
    else if (!(moving.has(t.loopId) && t.status !== 'done')) res.push(t);
  });
  state.tasks.tasks = res;
}
// Entrelace un pour un les chapitres pas encore démarrés de toutes les matières (ordre interne gardé)
export function interleaveAll() {
  const list = tasks();
  const heads = headSlots().map((i) => list[i]);
  const byM = new Map();
  for (const t of heads) (byM.get(t.matiere) || byM.set(t.matiere, []).get(t.matiere)).push(t);
  roundRobin([...byM.values()]);
}

// Lance (ou relance) un tour : les tâches à faire de l'ancien tour sont supprimées, les faites restent.
// pos : 'mix' (entrelacé avec les tâches en cours), 'end' (tout à la fin), 'start' (juste après la tâche en cours)
export function launchTour(m, pos = 'mix') {
  const b = base(m);
  const old = tourTasks(m).filter((t) => t.status !== 'done').map((t) => t.id);
  if (old.length) deleteTasks(old);
  b.tourId = 'T' + uid();
  b.tourPrio = b.items.filter((x) => x.prio).map((x) => x.id);
  const items = b.items.filter((x) => !x.hidden);
  const loops = items.map((e) => loopFor(m, e));
  const flat = loops.flat();
  const list = tasks();
  const ai = list.findIndex((t) => t.status !== 'done');
  if (pos === 'start' && ai !== -1) list.splice(ai + 1, 0, ...flat);
  else list.push(...flat);
  if (pos === 'mix') {
    const mine = new Set(loops.map((l) => l[0]?.loopId));
    const heads = headSlots().map((i) => tasks()[i]);
    roundRobin([heads.filter((t) => !mine.has(t.loopId)), heads.filter((t) => mine.has(t.loopId))]);
  }
  return { items: items.length, tasks: flat.length, removed: old.length };
}
// Arrête le tour : seules les tâches pas encore faites sont retirées
export function stopTour(m) {
  const ids = tourTasks(m).filter((t) => t.status !== 'done').map((t) => t.id);
  deleteTasks(ids);
  base(m).tourId = null;
  delete base(m).tourPrio;
  return ids.length;
}

// Garde-fou : modifier la base (ajout, ★, masquer, retirer, ordre) ne touche jamais le tour en cours.
// Les changements attendent « Appliquer au tour en cours » (applyToTour). Seul un nouveau tour les prend d'office.
export function addBaseItem(m, e, { skipSteps } = {}) {
  const b = base(m);
  const entry = newEntry({ items: String(e.item || '').match(/\d+/g) || [], chapter: e.chapter, color: e.color });
  if (skipSteps?.length) entry.skipSteps = skipSteps;
  b.items.push(entry);
  return { pending: tourActive(m), id: entry.id };
}
export function hideBaseItem(m, id) { const e = baseEntry(m, id); if (e) e.hidden = true; }
export function showBaseItem(m, id) { const e = baseEntry(m, id); if (e) e.hidden = false; }
// Retire un chapitre de la base. withDone : ses tâches faites (et leur historique) sont supprimées tout de suite ;
// ses tâches à faire du tour en cours partent seulement à l'application.
export function removeBaseItem(m, id, withDone = false) {
  const b = base(m);
  b.items = b.items.filter((x) => x.id !== id);
  if (!withDone) return 0;
  const ids = allTasks().filter((t) => t.baseId === id && t.status === 'done').map((t) => t.id);
  deleteTasks(ids);
  return ids.length;
}

// Ordre actuel des chapitres pas encore démarrés du tour, dans la file
function queueOrder(m) {
  const tid = base(m).tourId;
  const seen = [];
  for (const t of tasks()) {
    if (t.tourId !== tid || t.status === 'done' || !t.baseId || seen.includes(t.baseId)) continue;
    seen.push(t.baseId);
  }
  return seen.filter((id) => !entryStarted(m, id));
}

// Modifications de la base pas encore appliquées au tour en cours (ids de chapitres concernés)
export function pendingTour(m) {
  if (!tourActive(m)) return { n: 0, items: new Set(), order: false, prio: false };
  const b = base(m);
  const tt = tourTasks(m);
  const inBase = new Set(b.items.map((e) => e.id));
  const items = new Set();
  for (const t of tt) if (t.status !== 'done' && !inBase.has(t.baseId)) items.add(t.baseId); // retirés de la base
  for (const e of b.items) {
    const mine = tt.filter((t) => t.baseId === e.id);
    const inQueue = tasks().some((t) => t.tourId === b.tourId && t.status !== 'done' && t.baseId === e.id);
    const isParked = parked().some((t) => t.tourId === b.tourId && t.baseId === e.id);
    if (e.hidden && inQueue) items.add(e.id); // à masquer
    if (!e.hidden && (isParked || !mine.length)) items.add(e.id); // à réafficher, ou ajouté à la base
  }
  const prioNow = b.items.filter((e) => e.prio).map((e) => e.id).sort().join();
  const prio = prioNow !== (b.tourPrio || []).slice().sort().join();
  const q = queueOrder(m);
  const expected = b.items.map((e) => e.id).filter((k) => q.includes(k));
  const pr = new Set(b.tourPrio || []);
  const exp2 = [...expected.filter((k) => pr.has(k)), ...expected.filter((k) => !pr.has(k))];
  const order = exp2.join() !== q.join();
  return { n: items.size + (prio ? 1 : 0) + (order ? 1 : 0), items, order, prio };
}

// Applique la base au tour en cours : masqués sortis, réaffichés remis, ajoutés créés, retirés enlevés, ordre et ★
export function applyToTour(m) {
  const b = base(m);
  if (!tourActive(m)) return null;
  const r = { hidden: 0, shown: 0, added: 0, removed: 0 };
  const inBase = new Set(b.items.map((e) => e.id));
  const gone = allTasks().filter((t) => t.tourId === b.tourId && t.status !== 'done' && !inBase.has(t.baseId)).map((t) => t.id);
  if (gone.length) { deleteTasks(gone); r.removed = gone.length; }
  for (const e of b.items) {
    if (e.hidden) { r.hidden += parkEntry(e.id); continue; }
    const n = unparkEntry(e.id);
    r.shown += n;
    if (!n && !tourTasks(m).some((t) => t.baseId === e.id)) {
      const loop = loopFor(m, e);
      tasks().push(...loop);
      r.added += loop.length;
    }
  }
  b.tourPrio = b.items.filter((e) => e.prio).map((e) => e.id);
  applyBaseOrder(m);
  return r;
}

export const itemInfo = (item) => (item ? (state.tasks.itemInfo ||= {})[item] ||= {} : {});
// v0.4.8 : mémos de pré-remplissage par ITEM + MATIÈRE (pages du chapitre, totaux de QCM par source).
// Un même n° d'item traité par deux matières a deux chapitres différents : rien ne se mélange.
const memoKey = (item, m) => `${item}|${m || ''}`;
export const memo = (item, m) => (item ? (state.tasks.memo ||= {})[memoKey(item, m)] ||= {} : {});
// v0.4.9 : mémo par CHAPITRE (entrée de la base) ; une tâche sans chapitre (« + Tâche ») garde item + matière
export const chapterMemo = (id) => (id ? (state.tasks.memo ||= {})['#' + id] ||= {} : {});
export const memoFor = (t) => (t?.baseId ? chapterMemo(t.baseId) : memo(t?.item, t?.matiere));
export const sameChapter = (a, b) => (a.baseId ? b.baseId === a.baseId : !b.baseId && b.item === a.item && b.matiere === a.matiere);
// Migration (une fois) : reconstruit les mémos à partir de l'historique de chaque matière.
// Pages : seule matière de l'item → ancienne valeur ; sinon pages lues du dernier cours de cette matière.
// Totaux de QCM : dernière session notée de cet item, dans cette matière, pour cette source.
// Les pages affichées des tâches de cours sont recalées sur la valeur de leur matière. Rien n'est supprimé.
export function ensureMemo() {
  if ((state.tasks.memoVersion || 0) >= 2) return false;
  const all = [...tasks(), ...parked()];
  if ((state.tasks.memoVersion || 0) < 1) memoV1(all);
  memoV2(all);
  state.tasks.memoVersion = 2;
  return true;
}
// v2 : un mémo par chapitre, depuis l'historique des tâches de ce chapitre (repli : mémo item + matière
// si le chapitre est le seul de cet item dans sa matière). Les pages des tâches de cours sont recalées.
function memoV2(all) {
  const byTask = new Map(all.map((t) => [t.id, t]));
  const ses = [...state.sessions.sessions].sort((a, b) => (a.end || '').localeCompare(b.end || ''));
  for (const [m, b] of Object.entries(bases())) {
    for (const e of b.items) {
      const mine = all.filter((t) => t.baseId === e.id);
      if (!mine.length) continue;
      const cm = chapterMemo(e.id);
      const alone = b.items.filter((x) => String(x.item) === String(e.item)).length === 1;
      const old = e.item ? (state.tasks.memo || {})[memoKey(e.item, m)] || {} : {};
      const ss = ses.filter((s) => byTask.get(s.taskId)?.baseId === e.id);
      const lastCours = ss.filter((s) => KINDS[s.kind]?.pages && s.pagesRead != null).pop();
      const pages = alone && old.pages != null ? old.pages : lastCours ? lastCours.pagesRead : null;
      if (pages != null) cm.pages = pages;
      for (const s of ss) if (KINDS[s.kind]?.score && (s.scoreMax != null || s.scoreAMax != null)) (cm.qcm ||= {})[s.source || s.kind] = { max: s.scoreMax, maxA: s.scoreAMax };
      if (!cm.qcm && alone && old.qcm) cm.qcm = JSON.parse(JSON.stringify(old.qcm));
      if (cm.pages != null) for (const t of mine) if (KINDS[t.kind]?.pages) t.pages = cm.pages;
    }
  }
}
function memoV1(all) {
  const mats = new Map();
  for (const t of all) if (t.item && t.matiere) (mats.get(String(t.item)) || mats.set(String(t.item), new Set()).get(String(t.item))).add(t.matiere);
  const ses = [...state.sessions.sessions].sort((a, b) => (a.end || '').localeCompare(b.end || ''));
  for (const [item, set] of mats) {
    const old = state.tasks.itemInfo?.[item] || {};
    for (const m of set) {
      const mm = memo(item, m);
      let pages = set.size === 1 ? old.pages ?? null : null;
      if (pages == null) {
        const last = ses.filter((s) => String(s.item) === item && s.matiere === m && KINDS[s.kind]?.pages && s.pagesRead != null).pop();
        if (last) pages = last.pagesRead;
      }
      if (pages != null) mm.pages = pages;
      for (const s of ses) {
        if (String(s.item) !== item || s.matiere !== m || !KINDS[s.kind]?.score || (s.scoreMax == null && s.scoreAMax == null)) continue;
        (mm.qcm ||= {})[s.source || s.kind] = { max: s.scoreMax, maxA: s.scoreAMax };
      }
      if (!mm.qcm && set.size === 1 && old.qcm) mm.qcm = JSON.parse(JSON.stringify(old.qcm));
      if (mm.pages != null) for (const t of all) if (String(t.item) === item && t.matiere === m && KINDS[t.kind]?.pages) t.pages = mm.pages;
    }
  }
}
// Renomme / supprime les mémos d'une matière
export function renameMemo(from, to) {
  const o = state.tasks.memo || {};
  for (const k of Object.keys(o)) { const i = k.lastIndexOf('|'); if (k.slice(i + 1) === from) { const nk = memoKey(k.slice(0, i), to); o[nk] = { ...o[k], ...(o[nk] || {}) }; delete o[k]; } }
}
function dropMemo(m) { const o = state.tasks.memo || {}; for (const k of Object.keys(o)) if (k.slice(k.lastIndexOf('|') + 1) === m) delete o[k]; }

// ---- Matières (liste gérée dans les Réglages) ------------------------------
export function matieres() {
  return [...(state.settings.matieres || [])].sort((a, b) => a.localeCompare(b, 'fr'));
}
export function usedMatieres() {
  const set = new Set();
  tasks().forEach((t) => t.matiere && set.add(t.matiere));
  state.errors.errors.forEach((e) => e.matiere && set.add(e.matiere));
  return set;
}

// ---- Carnet : évolution automatique du statut back-end ------------------
// Score ≥ seuil de maîtrise sur l'item ⇒ erreurs ouvertes « Consolidée » ;
// score < seuil de récidive ⇒ erreurs consolidées repassent « Récidive ».
export function applyScoreToErrors(item, pct, when = new Date().toISOString(), matiere = '') {
  const res = { changed: [], cleanedRecurrent: false };
  if (!item || pct == null || isNaN(pct)) return res;
  const s = state.settings;
  const hi = Number(s.masteryThreshold ?? 80);
  const lo = Number(s.relapseThreshold ?? 50);
  const counts = notionCounts();
  for (const e of state.errors.errors) {
    if (String(e.item) !== String(item) || e.date > when) continue;
    if (matiere && e.matiere && e.matiere !== matiere) continue; // une autre matière : ses erreurs ne bougent pas
    let next = null;
    if (pct >= hi && ['nouvelle', 'relue', 'recidive'].includes(e.statut)) next = 'consolidee';
    else if (pct < lo && e.statut === 'consolidee') next = 'recidive';
    if (!next) continue;
    res.changed.push(clone(e));
    if (next === 'consolidee' && (counts.get(notionKey(e)) || 0) >= 2) res.cleanedRecurrent = true;
    e.history = [...(e.history || []), { at: when, from: e.statut, to: next, why: `Score ${Math.round(pct)} % sur l'item ${item}` }];
    e.statut = next;
  }
  return res;
}

export const notionKey = (e) => norm(e.notion) || '∅';
export function notionCounts() {
  const m = new Map();
  for (const e of state.errors.errors) {
    const k = notionKey(e);
    if (k !== '∅') m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

// Avancement par item : un item est terminé quand toutes ses tâches le sont.
export function itemProgress() {
  const map = {};
  for (const t of tasks()) {
    if (!t.item) continue;
    const it = (map[t.item] ||= { item: t.item, total: 0, done: 0, color: t.color, rank: t.rank, coeff2: t.coeff2, matiere: t.matiere, chapter: t.chapter, doneAt: null });
    it.total++;
    if (t.status === 'done') {
      it.done++;
      if (!it.doneAt || t.doneAt > it.doneAt) it.doneAt = t.doneAt;
    }
    if (t.color) it.color = t.color;
    if (t.rank) it.rank = t.rank;
  }
  for (const it of Object.values(map)) if (it.done < it.total) it.doneAt = null;
  return map;
}

// Pourcentages de score d'une session : général, rang A, rang B (déduit)
export function scorePcts(s) {
  const all = s.score != null && s.scoreMax ? (s.score / s.scoreMax) * 100 : null;
  const a = s.scoreA != null && s.scoreAMax ? (s.scoreA / s.scoreAMax) * 100 : null;
  let b = null;
  if (s.score != null && s.scoreMax && s.scoreA != null && s.scoreAMax != null && s.scoreMax - s.scoreAMax > 0) {
    b = ((s.score - s.scoreA) / (s.scoreMax - s.scoreAMax)) * 100;
  }
  return { all, a, b };
}

// ---- Suppression définitive (tâches + historique lié) ----------------------
// Supprimer une tâche supprime aussi ses sessions : les statistiques ne gardent que ce qui existe.
export function snapshot() {
  return { tasks: clone(state.tasks), sessions: clone(state.sessions), errors: clone(state.errors) };
}
export function restoreSnapshot(snap) {
  state.tasks = snap.tasks;
  state.sessions = snap.sessions;
  state.errors = snap.errors;
  saveTasks(); saveSessions(); saveErrors();
}
export function deleteTasks(ids) {
  const set = new Set(ids);
  state.tasks.tasks = tasks().filter((t) => !set.has(t.id));
  if (state.tasks.parked) state.tasks.parked = parked().filter((t) => !set.has(t.id));
  state.sessions.sessions = state.sessions.sessions.filter((s) => !set.has(s.taskId));
  cleanItemInfo();
}
// Sessions dont la tâche n'existe plus (supprimée avant la v0.3.2) : retirées
export function purgeOrphans() {
  const ids = new Set([...tasks(), ...parked()].map((t) => t.id));
  const n = state.sessions.sessions.length;
  state.sessions.sessions = state.sessions.sessions.filter((s) => !s.taskId || ids.has(s.taskId));
  const removed = n - state.sessions.sessions.length;
  return removed + cleanItemInfo();
}
function cleanItemInfo() {
  const items = new Set([...tasks(), ...parked()].map((t) => t.item).filter(Boolean).map(String));
  for (const b of Object.values(state.tasks.bases || {})) for (const e of b.items) for (const it of e.items || [e.item]) if (it) items.add(String(it));
  let n = 0;
  for (const k of Object.keys(state.tasks.itemInfo || {})) if (!items.has(k)) { delete state.tasks.itemInfo[k]; n++; }
  const chaps = new Set([...tasks(), ...parked()].map((t) => t.baseId).filter(Boolean));
  for (const b of Object.values(state.tasks.bases || {})) for (const e of b.items) chaps.add(e.id);
  for (const k of Object.keys(state.tasks.memo || {})) {
    if (k.startsWith('#') ? !chaps.has(k.slice(1)) : !items.has(k.slice(0, k.lastIndexOf('|')))) delete state.tasks.memo[k];
  }
  return n;
}
// Supprime une matière et TOUT ce qui s'y rattache : tâches (faites ou non), sessions, erreurs, imports classés
export function deleteMatiere(name) {
  const ids = [...tasks(), ...parked()].filter((t) => t.matiere === name).map((t) => t.id);
  if (state.tasks.bases) delete state.tasks.bases[name];
  dropMemo(name);
  deleteTasks(ids);
  state.sessions.sessions = state.sessions.sessions.filter((s) => s.matiere !== name);
  state.errors.errors = state.errors.errors.filter((e) => e.matiere !== name);
  return ids.length;
}
