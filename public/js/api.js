// Accès au serveur local. Les sauvegardes sont sérialisées par fichier et regroupées
// (si plusieurs modifications arrivent pendant une écriture, seule la dernière version part ensuite).
// v0.5 :
//  - chaque sauvegarde porte la révision du fichier que la page connaît : si une autre fenêtre a écrit
//    entre-temps, le serveur refuse (409) et la page se recharge au lieu d'écraser ce travail ;
//  - une sauvegarde qui échoue (serveur arrêté, disque plein…) est réessayée seule, de plus en plus
//    espacée, et le badge « Non enregistré » reste visible tant qu'elle n'est pas passée.
const saveIndicator = () => document.getElementById('save-state');
const queues = {};
const revs = {}; // révision connue de chaque fichier (tasks, sessions)
let frozen = false; // conflit détecté : plus aucune écriture depuis cette page
let failing = false;

async function request(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(data.error || `Erreur ${r.status}`);
    e.status = r.status;
    e.conflict = !!data.conflict;
    e.unavailable = !!data.unavailable;
    throw e;
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body || {}),
  async state() {
    const s = await request('GET', '/api/state');
    for (const n of ['tasks', 'sessions', 'errors']) if (Number.isInteger(s[n]?.rev)) revs[n] = s[n].rev;
    return s;
  },

  // Sauvegarde d'un fichier complet (tasks | errors | sessions)
  save(name, doc) {
    const q = (queues[name] ||= { running: false, pending: null, waiters: [], tries: 0, timer: null });
    if (frozen) return Promise.reject(Object.assign(new Error('Page à recharger'), { conflict: true }));
    q.pending = JSON.parse(JSON.stringify(doc));
    const done = new Promise((res, rej) => q.waiters.push({ res, rej }));
    if (q.timer) { clearTimeout(q.timer); q.timer = null; } // une nouvelle modification relance l'essai tout de suite
    if (!q.running) flush(name);
    return done;
  },

  // Des sauvegardes attendent encore (échec ou en cours) : utile avant de fermer la page
  unsaved: () => Object.values(queues).some((q) => q.running || q.pending),
  retryNow() { for (const [n, q] of Object.entries(queues)) if (q.pending && !q.running) { clearTimeout(q.timer); q.timer = null; flush(n); } },
  isFrozen: () => frozen,

  // Appelé avec les révisions du serveur (/api/rev) : un fichier modifié par une autre fenêtre
  // pendant que celle-ci n'écrivait pas = conflit (la page se recharge avant d'écraser quoi que ce soit)
  checkRemote(docs) {
    if (frozen || !docs) return;
    for (const n of ['tasks', 'sessions']) {
      const q = queues[n];
      if (q && (q.running || q.pending)) continue;
      if (Number.isInteger(docs[n]) && Number.isInteger(revs[n]) && docs[n] > revs[n]) return conflict(n);
    }
  }
};

function conflict(name) {
  if (frozen) return;
  frozen = true;
  for (const q of Object.values(queues)) { clearTimeout(q.timer); q.pending = null; q.waiters.forEach((w) => w.rej(Object.assign(new Error('Conflit'), { conflict: true }))); q.waiters = []; }
  window.dispatchEvent(new CustomEvent('save-conflict', { detail: { name } }));
}

async function flush(name) {
  const q = queues[name];
  q.running = true;
  setIndicator('saving');
  while (q.pending && !frozen) {
    const doc = q.pending;
    const waiters = q.waiters;
    q.pending = null;
    q.waiters = [];
    if (Number.isInteger(revs[name]) && name !== 'errors') doc.rev = revs[name];
    try {
      const r = await request('POST', '/api/save/' + name, doc);
      if (Number.isInteger(r.rev)) revs[name] = r.rev;
      q.tries = 0;
      waiters.forEach((w) => w.res());
    } catch (e) {
      if (e.status === 409 && e.conflict) {
        waiters.forEach((w) => w.rej(e));
        q.running = false;
        conflict(name);
        return;
      }
      // Échec : la version la plus récente reste en attente et repart seule plus tard
      if (!q.pending) q.pending = doc;
      waiters.forEach((w) => w.rej(e));
      q.tries += 1;
      const wait = Math.min(30000, 1000 * 2 ** (q.tries - 1)); // 1, 2, 4, 8, 16, 30 s…
      if (!failing) window.dispatchEvent(new CustomEvent('save-error', { detail: e }));
      failing = true;
      setIndicator('error', e.message);
      q.running = false;
      q.timer = setTimeout(() => { q.timer = null; flush(name); }, wait);
      return;
    }
  }
  q.running = false;
  const anyLeft = Object.values(queues).some((x) => x.running || x.pending);
  if (!anyLeft) {
    if (failing) window.dispatchEvent(new CustomEvent('save-recovered'));
    failing = false;
    setIndicator('ok');
  }
}

function setIndicator(state, msg) {
  const el = saveIndicator();
  const warn = document.getElementById('save-warn');
  if (warn) warn.hidden = !(state === 'error' || (failing && state === 'saving'));
  if (!el) return;
  el.className = 'save-state ' + (state === 'ok' ? '' : state);
  el.title = state === 'ok' ? 'Tout est sauvegardé' : state === 'saving' ? 'Sauvegarde…' : 'Échec de sauvegarde : ' + msg + ' (nouvel essai automatique)';
}
